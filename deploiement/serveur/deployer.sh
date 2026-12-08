#!/bin/bash
# Met en service une version de la plateforme sur le serveur (lot 1d).
#
# Installé par 06_deploiement.sh dans /usr/local/sbin/mathnexus-deployer (propriété de root : ni GitHub ni le
# compte ubuntu ne peuvent le modifier). C'est la « commande forcée » de la clé SSH de GitHub Actions : quoi que
# GitHub envoie, sshd lance CE script, et la demande arrive dans SSH_ORIGINAL_COMMAND. On peut aussi le lancer à
# la main sur le serveur : mathnexus-deployer etat | deployer <sha> | revenir
#
#   deployer <sha>  1. vérifie que <sha> est un commit de main (jamais une autre branche)
#                   2. copie la base (pg_dump) AVANT de toucher à quoi que ce soit
#                   3. passe le dépôt sur ce commit, reconstruit et redémarre (docker compose up --build --wait)
#                   4. vérifie que le site répond en HTTPS
#                   5. en cas d'échec en 3 ou 4 : remet automatiquement la version d'avant
#   revenir         remet la version précédente (deux « revenir » de suite font l'aller-retour)
#   etat            version en service, version précédente, derniers déploiements
#
# La base n'est JAMAIS restaurée automatiquement : cela effacerait ce qui a été écrit depuis. Si une migration
# l'a abîmée, la copie faite avant le déploiement est dans $SAUVEGARDES (voir deploiement/README.md).
set -euo pipefail
umask 077   # tout ce que crée ce script (copies de la base, journal) n'est lisible que par son propriétaire

DEPOT="${MATHNEXUS_DEPOT:-$HOME/mathnexus-plateforme}"
ETAT="${MATHNEXUS_ETAT:-$HOME/.mathnexus-deploiement}"
SAUVEGARDES="$ETAT/sauvegardes"
COPIES_GARDEES=5
ATTENTE_VERROU="${MATHNEXUS_ATTENTE_VERROU:-900}"   # secondes à attendre un déploiement déjà en cours
ESSAIS_SITE="${MATHNEXUS_ESSAIS_SITE:-30}"          # essais de curl, espacés de 2 s
ATTENTE_SERVICES="${MATHNEXUS_ATTENTE_SERVICES:-20}" # secondes avant de regarder si worker et beat tiennent
SHA_VALIDE='^[0-9a-f]{40}$'

refuser() { echo "Refusé : $1" >&2; exit 64; }
dire()    { echo "[déploiement] $*"; }
erreur()  { echo "[déploiement] $*" >&2; }

# Journal des déploiements : un fichier sur le serveur, et le journal système (journalctl -t mathnexus-deploiement).
noter() {
    local ligne
    ligne="$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
    echo "$ligne" >> "$ETAT/journal.log"
    if command -v logger >/dev/null 2>&1; then logger -t mathnexus-deploiement -- "$*" || true; fi
}

# --- Lire la demande ----------------------------------------------------------------------------------------
# Par SSH, la demande est une chaîne : on la découpe en mots SANS l'interpréter (aucun eval, aucun $(...)).
if [ -n "${SSH_ORIGINAL_COMMAND+x}" ]; then
    read -r -a MOTS <<<"$SSH_ORIGINAL_COMMAND"
else
    MOTS=("$@")
fi
ACTION="${MOTS[0]:-}"
case "$ACTION:${#MOTS[@]}" in
    deployer:2)
        CIBLE="${MOTS[1]}"
        [[ "$CIBLE" =~ $SHA_VALIDE ]] || refuser "identifiant de commit invalide (40 caractères hexadécimaux attendus)" ;;
    revenir:1 | etat:1) ;;
    *) refuser "seules « deployer <sha> », « revenir » et « etat » sont acceptées" ;;
esac

mkdir -p "$ETAT"
chmod 700 "$ETAT"
cd "$DEPOT"

en_service() { cat "$ETAT/en_service" 2>/dev/null || git rev-parse HEAD; }
precedente() { cat "$ETAT/precedente" 2>/dev/null || true; }

if [ "$ACTION" = etat ]; then
    echo "En service : $(en_service)"
    echo "Précédente : $(precedente)"
    echo "Derniers déploiements :"
    tail -n 10 "$ETAT/journal.log" 2>/dev/null || echo "  (aucun)"
    exit 0
fi

# --- Un seul déploiement à la fois --------------------------------------------------------------------------
exec 9>"$ETAT/verrou"
flock -w "$ATTENTE_VERROU" 9 || { erreur "Un autre déploiement est en cours : réessayer plus tard."; exit 75; }

# --- Vérifications avant de toucher à quoi que ce soit ------------------------------------------------------
# Un fichier suivi par git modifié à la main sur le serveur serait écrasé : on préfère s'arrêter.
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    erreur "Le dépôt a été modifié à la main sur le serveur (git status) : rien n'est fait."
    exit 1
fi

ACTUELLE="$(en_service)"
if [ "$ACTION" = revenir ]; then
    CIBLE="$(precedente)"
    [ -n "$CIBLE" ] || { erreur "Aucune version précédente connue : rien n'est fait."; exit 1; }
fi

# La cible doit être dans l'historique de main tel que GitHub le donne (clé de lecture seule du serveur).
# Même volée, la clé de GitHub Actions ne peut donc mettre en service qu'un code déjà fusionné.
git fetch --quiet origin main
if ! git cat-file -e "$CIBLE^{commit}" 2>/dev/null || ! git merge-base --is-ancestor "$CIBLE" origin/main; then
    erreur "Le commit $CIBLE n'est pas dans main : rien n'est fait."
    exit 1
fi

# --- Copie de la base -----------------------------------------------------------------------------------------
mkdir -p "$SAUVEGARDES"
chmod 700 "$SAUVEGARDES"
COPIE="$SAUVEGARDES/avant-$(date -u +%Y%m%dT%H%M%SZ)-${CIBLE:0:12}.dump"
dire "Copie de la base dans $COPIE"
if ! docker compose exec -T db pg_dump -U mathnexus -Fc mathnexus > "$COPIE.partielle"; then
    rm -f "$COPIE.partielle"
    erreur "La copie de la base a échoué : rien n'est fait."
    exit 1
fi
mv "$COPIE.partielle" "$COPIE"
# Les plus récentes d'abord (le nom commence par la date) ; au-delà de COPIES_GARDEES, on efface.
find "$SAUVEGARDES" -maxdepth 1 -name 'avant-*.dump' -printf '%f\n' | sort -r \
    | tail -n +$((COPIES_GARDEES + 1)) | while read -r ancienne; do rm -f -- "$SAUVEGARDES/$ancienne"; done

# --- Mise en service --------------------------------------------------------------------------------------------
URL_SITE="${MATHNEXUS_URL_SITE:-}"
if [ -z "$URL_SITE" ]; then
    DOMAINE="$(grep -E '^DOMAINE=' .env | tail -1 | cut -d= -f2- | tr -d "'\"")"
    [ -n "$DOMAINE" ] || { erreur "DOMAINE absent de .env."; exit 1; }
    URL_SITE="https://$DOMAINE"
fi

site_repond() {
    local essai
    for essai in $(seq 1 "$ESSAIS_SITE"); do
        if curl -fsS -o /dev/null --max-time 10 "$URL_SITE/api/auth/session/" \
            && curl -fsS -o /dev/null --max-time 10 "$URL_SITE/"; then
            return 0
        fi
        [ "$essai" -eq "$ESSAIS_SITE" ] || sleep 2
    done
    return 1
}

# worker et beat n'ont pas de port ni de contrôle de santé : « --wait » les voit démarrer, pas planter quelques
# secondes plus tard (redémarrage en boucle). On attend un peu, puis ils doivent être « running ».
services_tiennent() {
    local s
    sleep "$ATTENTE_SERVICES"
    for s in worker beat; do
        if [ -z "$(docker compose ps --status running -q "$s")" ]; then
            erreur "$s n'est pas en marche (voir : docker compose logs --tail=40 $s)."
            return 1
        fi
    done
}

mettre_en_service() {
    git checkout --quiet --detach "$1"
    docker compose up -d --build --wait --wait-timeout 300 && site_repond && services_tiennent
}

dire "Passage de ${ACTUELLE:0:12} à ${CIBLE:0:12}"
if mettre_en_service "$CIBLE"; then
    [ "$CIBLE" = "$ACTUELLE" ] || echo "$ACTUELLE" > "$ETAT/precedente"
    echo "$CIBLE" > "$ETAT/en_service"
    noter "$ACTION $CIBLE ok"
    dire "En service : $CIBLE ($URL_SITE répond)."
    exit 0
fi

noter "$ACTION $CIBLE echec"
erreur "Échec de la mise en service de $CIBLE : retour automatique à $ACTUELLE."
if mettre_en_service "$ACTUELLE"; then
    noter "retour $ACTUELLE ok"
    erreur "Version $ACTUELLE remise en service. La base n'a PAS été restaurée ; si une migration l'a abîmée :"
    erreur "copie d'avant le déploiement : $COPIE (procédure dans deploiement/README.md)."
    exit 1
fi
noter "retour $ACTUELLE echec"
erreur "Le retour à $ACTUELLE a AUSSI échoué : intervenir à la main (docker compose ps ; docker compose logs)."
exit 2
