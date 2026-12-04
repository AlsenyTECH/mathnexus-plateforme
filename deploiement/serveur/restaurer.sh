#!/bin/bash
# Restaurer une sauvegarde de B2 (lot 1e). Installé par 07_sauvegarde.sh dans /usr/local/sbin/mathnexus-restaurer.
#
#   sudo mathnexus-restaurer liste                  les sauvegardes présentes dans B2
#   sudo mathnexus-restaurer telecharger <copie>    <copie> = quotidien/<date> ou mensuel/<date>
#                                                   → ~/restauration/<date>, TOUJOURS chiffré ; empreintes vérifiées
#   mathnexus-restaurer essai <date>   < clé        essai complet dans une pile Docker jetable « mathnexus-essai »
#                                                   (aucun port ouvert), contrôles, comparaison avec la production,
#                                                   puis la pile d'essai est effacée
#   mathnexus-restaurer reprise <date> < clé        SERVEUR NEUF seulement (pile de production jamais démarrée) :
#                                                   restaure base et fichiers, puis démarre toute la plateforme
#
# La clé PRIVÉE arrive par l'entrée standard, depuis ton PC (invite de commandes Windows) :
#   ssh mathnexus "mathnexus-restaurer essai <date>" < "%USERPROFILE%\mathnexus\cle-sauvegarde.txt"
# Elle traverse le tuyau SSH chiffré et ne vit que dans la mémoire de ce script : jamais écrite sur le disque.
# liste et telecharger ont besoin de sudo (la clé B2 est lisible par root seul) ; essai et reprise non (groupe docker).
set -euo pipefail
umask 077

CONFIG="${MATHNEXUS_SAUVEGARDE_CONFIG:-/etc/mathnexus-sauvegarde}"
if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ]; then MAISON="$(getent passwd "$SUDO_USER" | cut -d: -f6)"; else MAISON="$HOME"; fi
RESTAURATION="${MATHNEXUS_RESTAURATION:-$MAISON/restauration}"
DEPOT="${MATHNEXUS_DEPOT:-$MAISON/mathnexus-plateforme}"
DATE_VALIDE='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z$'
ESSAI=mathnexus-essai

refuser() { echo "Refusé : $1" >&2; exit 64; }
dire()    { echo "[restauration] $*"; }
erreur()  { echo "[restauration] $*" >&2; exit 1; }

# --- La demande ---------------------------------------------------------------------------------------------------
ACTION="${1:-}"
case "$ACTION:$#" in
    liste:1) ;;
    telecharger:2)
        [[ "${2%%/*}" =~ ^(quotidien|mensuel)$ && "${2#*/}" =~ $DATE_VALIDE ]] \
            || refuser "copie invalide : quotidien/<date> ou mensuel/<date> attendu (voir « liste »)"
        COPIE="$2"; DATE="${2#*/}" ;;
    essai:2 | reprise:2)
        [[ "$2" =~ $DATE_VALIDE ]] || refuser "date invalide (par exemple 2026-12-05T033000Z, voir « liste »)"
        DATE="$2" ;;
    *) refuser "demandes acceptées : liste | telecharger <copie> | essai <date> | reprise <date>" ;;
esac
DOSSIER="$RESTAURATION/${DATE:-}"

compartiment() {
    local c
    c="$(grep -E '^COMPARTIMENT=' "$CONFIG/sauvegarde.conf" 2>/dev/null | tail -1 | cut -d= -f2-)" || true
    [[ "$c" =~ ^[a-z0-9][a-z0-9-]{4,48}[a-z0-9]$ ]] || erreur "Réglages B2 illisibles ($CONFIG) : lancer avec sudo."
    echo "$c"
}

# Empreintes : chaque fichier doit être exactement celui que la sauvegarde a envoyé (manifeste.json).
verifier_empreintes() {
    python3 -I - "$1" <<'PY' || erreur "Empreinte différente de celle du manifeste : copie abîmée, ne pas l'utiliser."
import hashlib, json, pathlib, sys
dossier = pathlib.Path(sys.argv[1])
manifeste = json.loads((dossier / "manifeste.json").read_text())
for nom, attendu in manifeste["fichiers"].items():
    if pathlib.Path(nom).name != nom:
        sys.exit(f"nom de fichier refusé : {nom}")
    contenu = (dossier / nom).read_bytes()
    if len(contenu) != attendu["octets"] or hashlib.sha256(contenu).hexdigest() != attendu["sha256"]:
        sys.exit(f"empreinte différente : {nom}")
PY
}

# --- liste ---------------------------------------------------------------------------------------------------------
if [ "$ACTION" = liste ]; then
    C="$(compartiment)"
    for rangement in quotidien mensuel; do
        # Un dossier encore vide (mensuel/ avant le 1er du mois) n'existe pas pour B2 : ce n'est pas une erreur.
        rclone lsf --config "$CONFIG/rclone.conf" --dirs-only "b2:$C/$rangement" 2>/dev/null \
            | sed "s|^|$rangement/|; s|/\$||" || echo "($rangement : rien, ou B2 injoignable)" >&2
    done
    exit 0
fi

# --- telecharger ---------------------------------------------------------------------------------------------------
if [ "$ACTION" = telecharger ]; then
    C="$(compartiment)"
    mkdir -p "$RESTAURATION"
    rm -rf -- "$DOSSIER" "$DOSSIER.partiel"
    dire "Téléchargement de $COPIE (fichiers chiffrés)"
    rclone copy --config "$CONFIG/rclone.conf" "b2:$C/$COPIE" "$DOSSIER.partiel" || erreur "Téléchargement impossible."
    [ -f "$DOSSIER.partiel/manifeste.json" ] || erreur "Copie incomplète : manifeste.json absent."
    verifier_empreintes "$DOSSIER.partiel"
    mv "$DOSSIER.partiel" "$DOSSIER"
    if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ]; then chown -R "$SUDO_USER:" "$RESTAURATION"; fi
    dire "Prêt : $DOSSIER (empreintes vérifiées)."
    dire "Depuis ton PC : ssh mathnexus \"mathnexus-restaurer essai $DATE\" < \"%USERPROFILE%\\mathnexus\\cle-sauvegarde.txt\""
    exit 0
fi

# --- essai et reprise : vérifications avant de toucher à Docker ----------------------------------------------------
[ -f "$DOSSIER/manifeste.json" ] || erreur "Copie $DATE absente de $RESTAURATION : d'abord « sudo mathnexus-restaurer telecharger quotidien/$DATE »."
verifier_empreintes "$DOSSIER"
[ -f "$DEPOT/.env" ] || erreur "$DEPOT/.env absent : le préparer d'abord (deploiement/serveur/05_env.sh)."

if [ -t 0 ]; then
    erreur "La clé privée doit arriver par l'entrée standard, depuis ton PC :
  ssh mathnexus \"mathnexus-restaurer $ACTION $DATE\" < \"%USERPROFILE%\\mathnexus\\cle-sauvegarde.txt\""
fi
# tr : fichier écrit sous Windows (fins de ligne \r\n) ; on ne garde que la ligne de la clé, sans les commentaires.
IDENTITE="$(tr -d '\r' | grep -E '^AGE-SECRET-KEY-1[0-9A-Z]+$' | head -n 1 || true)"
[ -n "$IDENTITE" ] || erreur "Aucune clé privée reçue. Depuis ton PC :
  ssh mathnexus \"mathnexus-restaurer $ACTION $DATE\" < \"%USERPROFILE%\\mathnexus\\cle-sauvegarde.txt\""
ATTENDUE="$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["destinataire"])' "$DOSSIER/manifeste.json")"
RECUE="$(printf '%s\n' "$IDENTITE" | age-keygen -y 2>/dev/null || true)"
[ "$RECUE" = "$ATTENDUE" ] || erreur "Cette clé ne correspond pas à la sauvegarde (attendue : ${ATTENDUE:0:16}…)."
# <(…) : la clé passe à age par un tuyau (/dev/fd), jamais par un fichier.
dechiffrer() { age -d -i <(printf '%s\n' "$IDENTITE") "$DOSSIER/$1"; }

cd "$DEPOT"
PRODUCTION="$(basename "$DEPOT")"
if [ "$ACTION" = essai ]; then PROJET="$ESSAI"; else PROJET="$PRODUCTION"; fi
compose() { docker compose -p "$PROJET" "$@"; }

if [ "$ACTION" = reprise ]; then
    if [ -n "$(docker compose -p "$PRODUCTION" ps -a -q)" ] \
        || [ -n "$(docker volume ls -q --filter "name=^${PRODUCTION}_donnees_pg\$")" ]; then
        erreur "La pile de production existe déjà : « reprise » ne sert que sur un serveur neuf (rien n'est fait).
Sur ce serveur, pour un simple contrôle : « essai ». Pour remplacer une base abîmée : deploiement/README.md, section 7."
    fi
fi

DEBUT=$SECONDS
RESULTAT=échec
noter_essai() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $ACTION $DATE $RESULTAT ($((SECONDS - DEBUT)) s)" >> "$RESTAURATION/essais.log"; }
fin() {
    local code=$?
    if [ "$ACTION" = essai ] && [ -z "${MATHNEXUS_GARDER_ESSAI:-}" ]; then
        dire "Effacement de la pile d'essai"
        compose down -v --remove-orphans >/dev/null 2>&1 || true
    fi
    noter_essai
    if [ "$RESULTAT" != réussi ]; then echo "[restauration] ÉCHEC de « $ACTION $DATE » (code $code)." >&2; fi
}
trap fin EXIT
etape() { dire "$1"; shift; "$@" || erreur "étape ratée."; }

# --- Restauration --------------------------------------------------------------------------------------------------
if [ "$ACTION" = essai ]; then
    compose down -v --remove-orphans >/dev/null 2>&1 || true   # restes d'un essai interrompu
fi
etape "Construction de l'image de l'API" compose build api
etape "Base vide (PostgreSQL)" compose up -d --wait db
dire "Restauration de la base"
dechiffrer base.dump.age | compose exec -T db pg_restore -U mathnexus -d mathnexus --no-owner --exit-on-error \
    --single-transaction || erreur "pg_restore a échoué."
dire "Restauration des fichiers (photos de copies, sujets)"
dechiffrer fichiers.tar.age | compose run --rm --no-deps -T api tar -C /app/fichiers -xf - \
    || erreur "Extraction des fichiers impossible."
if [ "$ACTION" = essai ]; then
    # Sans le service web : Caddy n'est pas démarré, aucun port n'est ouvert sur Internet.
    etape "Démarrage de l'API (migrations, puis contrôle de santé)" compose up -d --wait api
else
    etape "Démarrage de toute la plateforme" compose up -d --wait
fi

# --- Contrôles -----------------------------------------------------------------------------------------------------
etape "Contrôle : aucune migration en attente" compose exec -T api python manage.py migrate --check
etape "Contrôle : chaque photo et chaque sujet retrouve son fichier" compose exec -T api python manage.py verifier_fichiers

read -r -d '' COMPTES <<'SQL' || true
SELECT table_name || '|' || (xpath('/row/c/text()',
       query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text
FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1;
SQL
compter() { docker compose -p "$1" exec -T db psql -U mathnexus -d mathnexus -tA -c "$COMPTES" 2>/dev/null || true; }
if [ "$ACTION" = essai ]; then
    dire "Lignes par table : production (maintenant) / essai (sauvegarde du $DATE)"
    python3 -I - <(compter "$PRODUCTION") <(compter "$ESSAI") <<'PY'
import sys
lire = lambda chemin: dict(l.split("|", 1) for l in open(chemin).read().split() if "|" in l)
production, essai = lire(sys.argv[1]), lire(sys.argv[2])
for table in sorted(set(production) | set(essai)):
    p, e = production.get(table, "-"), essai.get(table, "-")
    print(f"  {table:<40} {p:>8} {e:>8}{'' if p == e else '   ≠ (écrit depuis la sauvegarde ?)'}")
PY
fi

RESULTAT=réussi
VERSION="$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["version_code"])' "$DOSSIER/manifeste.json")"
dire "Version du code de la sauvegarde : ${VERSION:0:12} ; en service : $(git -c safe.directory="$DEPOT" rev-parse --short=12 HEAD 2>/dev/null || echo inconnue)"
if [ "$ACTION" = essai ]; then
    dire "ESSAI RÉUSSI : sauvegarde du $DATE restaurée et contrôlée en $((SECONDS - DEBUT)) s."
else
    dire "REPRISE TERMINÉE : la plateforme tourne avec la sauvegarde du $DATE. Vérifier : sudo bash deploiement/serveur/verifier_serveur.sh"
fi
