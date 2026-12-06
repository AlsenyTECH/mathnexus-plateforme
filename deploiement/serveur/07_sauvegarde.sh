#!/bin/bash
# Installe la sauvegarde quotidienne chiffrée vers Backblaze B2 (lot 1e).
# Usage, depuis le dossier du dépôt : sudo bash deploiement/serveur/07_sauvegarde.sh ~/cle_age.pub
#   (cle_age.pub : la clé PUBLIQUE age fabriquée sur ton PC par age-keygen, envoyée par scp ;
#    voir deploiement/README.md, section 7)
# Rejouable : à relancer après chaque changement de sauvegarder.sh ou restaurer.sh (verifier_serveur.sh le signale). Les réglages
# déjà écrits (clé B2 comprise) sont gardés ; pour les refaire : sudo rm /etc/mathnexus-sauvegarde/rclone.conf
#
# 1. installe age et rclone (paquets d'Ubuntu) ;
# 2. copie sauvegarder.sh et restaurer.sh dans /usr/local/sbin/mathnexus-sauvegarder et mathnexus-restaurer
#    (root : le compte ubuntu peut les lancer, pas les modifier) ;
# 3. écrit /etc/mathnexus-sauvegarde (700, root) : destinataire.txt, sauvegarde.conf, rclone.conf (600) ;
# 4. installe et active la minuterie systemd (chaque nuit à 03 h 30).
#
# MATHNEXUS_ESSAI=1 (tests seulement) : sans root, sans apt ni systemctl, vers des chemins d'essai.
set -euo pipefail

erreur() { echo "$1" >&2; exit 1; }
ESSAI="${MATHNEXUS_ESSAI:-}"

[ "$(id -u)" -eq 0 ] || [ "$ESSAI" = 1 ] || erreur "À lancer avec sudo."
[ $# -eq 1 ] || erreur "Usage : sudo bash $0 ~/cle_age.pub"

DOSSIER="$(cd "$(dirname "$0")" && pwd)"
DEPOT="$(cd "$DOSSIER/../.." && pwd)"
CONFIG="${MATHNEXUS_SAUVEGARDE_CONFIG:-/etc/mathnexus-sauvegarde}"
COMMANDE="${MATHNEXUS_COMMANDE:-/usr/local/sbin/mathnexus-sauvegarder}"
SYSTEMD="${MATHNEXUS_SYSTEMD:-/etc/systemd/system}"

# --- La clé reçue : une clé PUBLIQUE age, rien d'autre -----------------------------------------------------------
[ -f "$1" ] || erreur "Fichier introuvable : $1"
if grep -q "AGE-SECRET-KEY-" "$1"; then
    erreur "$1 contient une clé PRIVÉE : elle ne doit jamais être sur le serveur.
Efface-la tout de suite : shred -u $1
Puis envoie seulement la clé publique (la ligne « age1… », voir deploiement/README.md, section 7)."
fi
DESTINATAIRE="$(grep -v '^#' "$1" | tr -d '[:space:]')"
[[ "$DESTINATAIRE" =~ ^age1[02-9ac-hj-np-z]{58}$ ]] || erreur "Clé publique age invalide (une ligne « age1… » attendue)."

# --- 1. Programmes ---------------------------------------------------------------------------------------------------
if [ "$ESSAI" != 1 ]; then
    apt-get install -y -q age rclone >/dev/null
fi

# --- 2. Les scripts, hors du dépôt -----------------------------------------------------------------------------------
RESTAURER="$(dirname "$COMMANDE")/mathnexus-restaurer"
install -d -m 0755 "$(dirname "$COMMANDE")"
if [ "$ESSAI" = 1 ]; then
    install -m 0755 "$DOSSIER/sauvegarder.sh" "$COMMANDE"
    install -m 0755 "$DOSSIER/restaurer.sh" "$RESTAURER"
else
    install -o root -g root -m 0755 "$DOSSIER/sauvegarder.sh" "$COMMANDE"
    install -o root -g root -m 0755 "$DOSSIER/restaurer.sh" "$RESTAURER"
fi

# --- 3. Réglages -------------------------------------------------------------------------------------------------------
umask 077
install -d -m 0700 "$CONFIG"
echo "$DESTINATAIRE" > "$CONFIG/destinataire.txt"

if [ ! -f "$CONFIG/rclone.conf" ]; then
    echo "Réglages de Backblaze B2 (voir deploiement/README.md, section 7) :"
    # Réponses tapées ou envoyées depuis un fichier du Bloc-notes (fins de ligne Windows, marque UTF-8, espaces,
    # dernière ligne sans retour) : on nettoie avant de contrôler. « || [ -n … ] » : read rend 1 à la fin du
    # fichier même quand il a lu la valeur.
    nettoyer() { local v="${1//$'\r'/}"; v="${v#$'\xEF\xBB\xBF'}"; v="${v#"${v%%[![:space:]]*}"}"; printf '%s' "${v%"${v##*[![:space:]]}"}"; }
    read -r -p "Nom du compartiment (bucket) : " COMPARTIMENT || [ -n "$COMPARTIMENT" ]
    COMPARTIMENT="$(nettoyer "$COMPARTIMENT")"
    [[ "$COMPARTIMENT" =~ ^[a-z0-9][a-z0-9-]{4,48}[a-z0-9]$ ]] \
        || erreur "Nom de compartiment invalide (6 à 50 caractères : a-z, 0-9, -). Rien n'est écrit."
    read -r -p "keyID de la clé d'application : " ID_CLE || [ -n "$ID_CLE" ]
    ID_CLE="$(nettoyer "$ID_CLE")"
    [[ "$ID_CLE" =~ ^[0-9a-f]{12,40}$ ]] || erreur "keyID invalide (chiffres et lettres a-f). Rien n'est écrit."
    # -s : la clé n'apparaît jamais à l'écran.
    read -r -s -p "applicationKey (rien ne s'affiche pendant la frappe) : " CLE_APP || [ -n "$CLE_APP" ]; echo
    CLE_APP="$(nettoyer "$CLE_APP")"
    [[ "$CLE_APP" =~ ^[A-Za-z0-9+/]{20,64}$ ]] || erreur "applicationKey invalide. Rien n'est écrit."

    printf 'COMPARTIMENT=%s\nDEPOT=%s\n' "$COMPARTIMENT" "$DEPOT" > "$CONFIG/sauvegarde.conf"
    # hard_delete = false : rclone ne demande jamais une suppression définitive (la clé n'en a de toute façon pas le droit).
    TEMPORAIRE="$(mktemp "$CONFIG/rclone.conf.XXXXXX")"
    printf '[b2]\ntype = b2\naccount = %s\nkey = %s\nhard_delete = false\n' "$ID_CLE" "$CLE_APP" > "$TEMPORAIRE"
    mv "$TEMPORAIRE" "$CONFIG/rclone.conf"
else
    echo "Réglages B2 déjà présents dans $CONFIG : gardés."
fi
chmod 600 "$CONFIG"/*

# --- 4. Minuterie ------------------------------------------------------------------------------------------------------
install -d -m 0755 "$SYSTEMD"
install -m 0644 "$DOSSIER/mathnexus-sauvegarde.service" "$DOSSIER/mathnexus-sauvegarde.timer" "$SYSTEMD/"
if [ "$ESSAI" != 1 ]; then
    systemctl daemon-reload
    systemctl enable --now mathnexus-sauvegarde.timer
    echo
    systemctl list-timers mathnexus-sauvegarde.timer --no-pager || true
fi

echo
echo "Installés : $COMMANDE, $RESTAURER"
echo "Réglages : $CONFIG (destinataire : ${DESTINATAIRE:0:12}…)"
echo "Première sauvegarde, tout de suite : sudo systemctl start mathnexus-sauvegarde"
echo "Puis son journal :                   journalctl -u mathnexus-sauvegarde -n 30 --no-pager"
