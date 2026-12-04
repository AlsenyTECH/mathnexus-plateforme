#!/bin/bash
# Prépare le déploiement automatique (lot 1d) : installe le script de déploiement et la clé limitée de GitHub.
# Usage, depuis le dossier du dépôt : sudo bash deploiement/serveur/06_deploiement.sh ~/cle_github.pub
#   (cle_github.pub : la clé PUBLIQUE fabriquée sur ton PC, envoyée par scp ; voir deploiement/README.md)
# Rejouable : à relancer après chaque changement de deployer.sh (verifier_serveur.sh le signale).
#
# 1. deployer.sh est copié dans /usr/local/sbin/mathnexus-deployer, propriété de root : le compte ubuntu et GitHub
#    peuvent le lancer, pas le modifier. Il ne se met donc jamais à jour tout seul avec un git pull : c'est voulu.
# 2. La clé est ajoutée au compte qui lance sudo (ubuntu) avec deux options :
#      restrict        pas de terminal, pas de redirection de ports, d'agent ni d'X11
#      command="…"     quoi que GitHub envoie, sshd lance mathnexus-deployer (la demande arrive dans
#                      SSH_ORIGINAL_COMMAND) : la clé ne donne jamais de shell, même volée.
#    Ta propre clé n'est pas touchée ; une ancienne clé de GitHub est remplacée.
# 3. Affiche la ligne « known_hosts » du serveur, à copier dans les secrets GitHub (empreinte épinglée).
#
# MATHNEXUS_ESSAI=1 (tests seulement) : lancement sans root, vers MATHNEXUS_COMMANDE et MATHNEXUS_CLES.
set -euo pipefail

erreur() { echo "$1" >&2; exit 1; }
ESSAI="${MATHNEXUS_ESSAI:-}"
REPERE="github-actions-deploiement"

[ "$(id -u)" -eq 0 ] || [ "$ESSAI" = 1 ] || erreur "À lancer avec sudo."
UTILISATEUR="${SUDO_USER:-}"
if [ -z "$UTILISATEUR" ] || [ "$UTILISATEUR" = root ]; then
    erreur "Lancer depuis ton compte (ubuntu) avec sudo, pas en root."
fi
[ $# -eq 1 ] || erreur "Usage : sudo bash $0 ~/cle_github.pub"

DOSSIER="$(cd "$(dirname "$0")" && pwd)"
COMMANDE="${MATHNEXUS_COMMANDE:-/usr/local/sbin/mathnexus-deployer}"
MAISON="$(getent passwd "$UTILISATEUR" | cut -d: -f6)"
CLES="${MATHNEXUS_CLES:-$MAISON/.ssh/authorized_keys}"

# --- La clé reçue : exactement une ligne « ssh-ed25519 <base64> [commentaire] », sans options ----------------
[ -f "$1" ] || erreur "Fichier introuvable : $1"
[ "$(grep -c . "$1")" -eq 1 ] || erreur "Le fichier doit contenir exactement une clé publique."
read -r TYPE CORPS _ < "$1"
[ "$TYPE" = ssh-ed25519 ] || erreur "Clé ed25519 attendue (ssh-keygen -t ed25519), reçu : ${TYPE:-rien}."
[[ "$CORPS" =~ ^AAAAC3NzaC1lZDI1NTE5[A-Za-z0-9+/]+=*$ ]] || erreur "Clé publique illisible."
# ssh-keygen relit la clé : une clé tronquée ou abîmée au copier-coller est refusée ici, pas au déploiement.
echo "$TYPE $CORPS" | ssh-keygen -l -f /dev/stdin >/dev/null 2>&1 || erreur "Clé publique invalide."

# --- 1. Le script de déploiement, hors du dépôt -------------------------------------------------------------------
install -d -m 0755 "$(dirname "$COMMANDE")"
if [ "$ESSAI" = 1 ]; then
    install -m 0755 "$DOSSIER/deployer.sh" "$COMMANDE"
else
    install -o root -g root -m 0755 "$DOSSIER/deployer.sh" "$COMMANDE"
fi

# --- 2. La clé limitée --------------------------------------------------------------------------------------------
LIGNE="restrict,command=\"$COMMANDE\" $TYPE $CORPS $REPERE"
install -d -m 0700 "$(dirname "$CLES")"
NOUVEAU="$CLES.nouveau"
{ grep -v " $REPERE\$" "$CLES" 2>/dev/null || true; echo "$LIGNE"; } > "$NOUVEAU"
chmod 600 "$NOUVEAU"
if [ "$ESSAI" != 1 ]; then
    chown "$UTILISATEUR:" "$NOUVEAU" "$(dirname "$CLES")"
fi
mv "$NOUVEAU" "$CLES"   # remplacement d'un seul coup : jamais de fichier à moitié écrit

echo "Installé : $COMMANDE"
echo "Clé de GitHub ajoutée à $CLES :"
echo "  $(echo "$TYPE $CORPS" | ssh-keygen -l -f /dev/stdin)"
echo "  options : restrict, command=\"$COMMANDE\""

# --- 3. Ce qu'il faut copier dans GitHub ---------------------------------------------------------------------------
IP="${IP_SERVEUR:-$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')}"
CLE_HOTE=/etc/ssh/ssh_host_ed25519_key.pub
if [ -r "$CLE_HOTE" ]; then
    echo
    echo "Secret GitHub SERVEUR_KNOWN_HOSTS (une ligne, à copier telle quelle) :"
    echo "$IP $(cut -d' ' -f1,2 "$CLE_HOTE")"
    echo "Empreinte, à comparer avec celle que ton PC a acceptée : $(ssh-keygen -l -f "$CLE_HOTE" | cut -d' ' -f2)"
fi
