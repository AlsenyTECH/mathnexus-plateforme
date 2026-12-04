#!/bin/bash
# Sauvegarde quotidienne chiffrée de la plateforme vers Backblaze B2 (lot 1e).
#
# Installé par 07_sauvegarde.sh dans /usr/local/sbin/mathnexus-sauvegarder (root), lancé chaque nuit par la
# minuterie systemd mathnexus-sauvegarde.timer ; à la main : sudo systemctl start mathnexus-sauvegarde
#
#   1. vérifie la configuration (/etc/mathnexus-sauvegarde) et qu'il y a assez de place sur le disque ;
#   2. copie la base (pg_dump) et le volume « fichiers » (tar), CHIFFRÉS AU VOL par age : rien en clair sur le
#      disque. age chiffre pour la clé PUBLIQUE d'Alseny ; la clé privée, seule capable de déchiffrer, reste
#      sur son PC. Un intrus sur le serveur ne peut donc pas relire les sauvegardes ;
#   3. écrit un manifeste (date, version du code, taille et empreinte SHA-256 de chaque fichier) ;
#   4. envoie le tout dans b2:<compartiment>/quotidien/<date>/ (et mensuel/<date>/ le 1er du mois), puis
#      vérifie que B2 a bien reçu les mêmes octets (rclone check) ;
#   5. note la réussite (derniere_reussite, lue par verifier_serveur.sh) ; tout échec sort en erreur.
#
# La rotation n'est PAS faite ici : ce sont les règles de cycle de vie du compartiment B2 qui effacent les vieilles
# copies (le script n'utilise que « copy » et « check », jamais de suppression). Object Lock en mode compliance
# empêche toute suppression avant 14 jours, quelle que soit la clé. Voir deploiement/README.md, section 7.
set -euo pipefail
umask 077

CONFIG="${MATHNEXUS_SAUVEGARDE_CONFIG:-/etc/mathnexus-sauvegarde}"
ETAT="${MATHNEXUS_SAUVEGARDE_ETAT:-/var/lib/mathnexus-sauvegarde}"
ATTENTE_VERROU="${MATHNEXUS_ATTENTE_VERROU:-3600}"
MARGE=$((2 * 1024 * 1024 * 1024))   # 2 Gio laissés libres en plus : la base en production ne doit jamais manquer de place

refuser() { echo "Refusé : $1" >&2; exit 64; }
dire()    { echo "[sauvegarde] $*"; }
erreur()  { echo "[sauvegarde] $*" >&2; }
noter() {
    echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$ETAT/journal.log"
    if command -v logger >/dev/null 2>&1; then logger -t mathnexus-sauvegarde -- "$*" || true; fi
}
lire_reglage() { grep -E "^$1=" "$CONFIG/sauvegarde.conf" 2>/dev/null | tail -1 | cut -d= -f2- || true; }

[ $# -eq 0 ] || refuser "ce script ne prend aucun argument"

# --- 1. Configuration ------------------------------------------------------------------------------------------
# Si la clé PRIVÉE a été copiée par erreur sur le serveur, le chiffrement ne protège plus rien : on s'arrête.
if grep -rqs "AGE-SECRET-KEY-" "$CONFIG"; then
    erreur "Une clé PRIVÉE age se trouve dans $CONFIG : elle ne doit jamais être sur le serveur."
    erreur "Supprime-la du serveur (garde-la sur ton PC), puis relance."
    exit 1
fi
DESTINATAIRE="$(tr -d '[:space:]' < "$CONFIG/destinataire.txt" 2>/dev/null || true)"
[[ "$DESTINATAIRE" =~ ^age1[02-9ac-hj-np-z]{58}$ ]] \
    || { erreur "Clé publique age absente ou invalide dans $CONFIG/destinataire.txt (age1… attendu)."; exit 1; }
COMPARTIMENT="$(lire_reglage COMPARTIMENT)"
[[ "$COMPARTIMENT" =~ ^[a-z0-9][a-z0-9-]{4,48}[a-z0-9]$ ]] \
    || { erreur "COMPARTIMENT invalide dans $CONFIG/sauvegarde.conf (6 à 50 caractères : a-z, 0-9, -)."; exit 1; }
DEPOT="$(lire_reglage DEPOT)"
DEPOT="${DEPOT:-/home/ubuntu/mathnexus-plateforme}"
[ -d "$DEPOT" ] || { erreur "Dépôt introuvable : $DEPOT"; exit 1; }
[ -f "$CONFIG/rclone.conf" ] || { erreur "Configuration rclone absente : $CONFIG/rclone.conf"; exit 1; }
RCLONE=(--config "$CONFIG/rclone.conf")

MAINTENANT="${MATHNEXUS_MAINTENANT:-$(date -u +%Y-%m-%dT%H%M%SZ)}"
[[ "$MAINTENANT" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z$ ]] || refuser "date invalide : $MAINTENANT"

mkdir -p "$ETAT"
chmod 700 "$ETAT"

# --- Une seule sauvegarde à la fois ----------------------------------------------------------------------------
exec 9>"$ETAT/verrou"
flock -w "$ATTENTE_VERROU" 9 || { erreur "Une autre sauvegarde est en cours."; exit 75; }

TRAVAIL="$(mktemp -d "$ETAT/travail.XXXXXX")"
trap 'rm -rf -- "$TRAVAIL"' EXIT
echec() { noter "$MAINTENANT echec : $1"; erreur "Échec : $1"; exit 1; }

cd "$DEPOT"

# --- Place sur le disque ---------------------------------------------------------------------------------------
# Les copies chiffrées passent par le disque avant l'envoi : il faut la taille de la base et des fichiers, plus la marge.
TAILLE_BASE="$(docker compose exec -T db psql -U mathnexus -d mathnexus -tAc "select pg_database_size('mathnexus')" | tr -d '[:space:]')" \
    || echec "taille de la base illisible"
TAILLE_FICHIERS="$(docker compose exec -T api du -sb /app/fichiers | cut -f1)" || echec "taille des fichiers illisible"
LIBRE="$(df --output=avail -B1 "$ETAT" | tail -1 | tr -d '[:space:]')"
for nombre in "$TAILLE_BASE" "$TAILLE_FICHIERS" "$LIBRE"; do
    [[ "$nombre" =~ ^[0-9]+$ ]] || echec "taille illisible : $nombre"
done
BESOIN=$((TAILLE_BASE + TAILLE_FICHIERS + MARGE))
if [ "$LIBRE" -lt "$BESOIN" ]; then
    echec "pas assez de place sur le disque ($((LIBRE / 1048576)) Mio libres, $((BESOIN / 1048576)) Mio nécessaires)"
fi

# --- 2. Copies chiffrées au vol --------------------------------------------------------------------------------
# pipefail : si pg_dump ou tar échoue au milieu, toute la ligne échoue (age seul ne le saurait pas).
dire "Base → base.dump.age"
docker compose exec -T db pg_dump -U mathnexus -Fc mathnexus | age -r "$DESTINATAIRE" -o "$TRAVAIL/base.dump.age" \
    || echec "copie de la base (pg_dump)"
dire "Volume fichiers → fichiers.tar.age"
docker compose exec -T api tar -C /app/fichiers -cf - . | age -r "$DESTINATAIRE" -o "$TRAVAIL/fichiers.tar.age" \
    || echec "copie des fichiers (tar)"

# --- 3. Manifeste (en clair : aucune donnée d'élève, seulement des tailles et des empreintes) --------------------
VERSION="$(git -c safe.directory="$DEPOT" rev-parse HEAD 2>/dev/null || echo inconnue)"
decrire() { printf '"%s": {"octets": %s, "sha256": "%s"}' "$1" "$(stat -c %s "$TRAVAIL/$1")" "$(sha256sum "$TRAVAIL/$1" | cut -d' ' -f1)"; }
{
    printf '{\n  "format": 1,\n  "date": "%s",\n  "version_code": "%s",\n  "destinataire": "%s",\n' "$MAINTENANT" "$VERSION" "$DESTINATAIRE"
    printf '  "fichiers": {\n    %s,\n    %s\n  }\n}\n' "$(decrire base.dump.age)" "$(decrire fichiers.tar.age)"
} > "$TRAVAIL/manifeste.json"

# --- 4. Envoi et vérification ----------------------------------------------------------------------------------
envoyer() {
    local cible="b2:$COMPARTIMENT/$1/$MAINTENANT"
    dire "Envoi vers $cible"
    rclone copy "${RCLONE[@]}" --immutable --no-traverse "$TRAVAIL" "$cible" || echec "envoi vers $cible"
    rclone check "${RCLONE[@]}" --one-way "$TRAVAIL" "$cible" || echec "vérification de $cible"
}
envoyer quotidien
if [ "${MAINTENANT:8:2}" = 01 ]; then envoyer mensuel; fi

# --- 5. Réussite -----------------------------------------------------------------------------------------------
echo "$MAINTENANT" > "$ETAT/derniere_reussite"
noter "$MAINTENANT ok ($(stat -c %s "$TRAVAIL/base.dump.age") + $(stat -c %s "$TRAVAIL/fichiers.tar.age") octets)"
dire "Terminé : $MAINTENANT"
