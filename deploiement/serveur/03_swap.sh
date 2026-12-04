#!/bin/bash
# Fichier d'échange (swap) de 2 Go : un filet de sécurité si la mémoire vient à manquer (construction des
# images, pic de requêtes), plutôt que l'arrêt brutal d'un processus (PostgreSQL par exemple).
# swappiness 10 : le noyau ne s'en sert qu'en dernier recours, la mémoire vive reste prioritaire.
# Usage : sudo bash deploiement/serveur/03_swap.sh   — rejouable.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }
FICHIER=/swapfile
TAILLE=2G

if swapon --show=NAME --noheadings | grep -qx "$FICHIER"; then
    echo "$FICHIER est déjà actif."
else
    [ -e "$FICHIER" ] || fallocate -l "$TAILLE" "$FICHIER" || dd if=/dev/zero of="$FICHIER" bs=1M count=2048
    chmod 600 "$FICHIER"   # il peut contenir des morceaux de mémoire : lisible par root seulement
    mkswap "$FICHIER" >/dev/null
    swapon "$FICHIER"
fi

# Réactivé à chaque démarrage
grep -qE "^${FICHIER}[[:space:]]" /etc/fstab || echo "$FICHIER none swap sw 0 0" >> /etc/fstab

echo "vm.swappiness=10" > /etc/sysctl.d/99-mathnexus-swap.conf
sysctl -q --system

swapon --show
free -h
