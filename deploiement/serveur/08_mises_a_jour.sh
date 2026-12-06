#!/bin/bash
# Mises à jour de sécurité automatiques d'Ubuntu (lot 1g) : unattended-upgrades, chaque jour, SEULEMENT les
# correctifs de sécurité (pas les nouvelles versions, qui pourraient changer un comportement). Si un correctif
# demande un redémarrage (noyau, bibliothèque C), le serveur redémarre à 04 h 30, après la sauvegarde de
# 03 h 35 ; les conteneurs repartent seuls (restart: unless-stopped). Docker vient de son propre dépôt :
# il n'est pas mis à jour ici (une nouvelle version de Docker se fait à la main, après lecture des notes).
# Usage : sudo bash deploiement/serveur/08_mises_a_jour.sh   — rejouable.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo (root)." >&2; exit 1; }

DEBIAN_FRONTEND=noninteractive apt-get install -y -qq unattended-upgrades >/dev/null

cat > /etc/apt/apt.conf.d/52mathnexus-mises-a-jour <<'CONF'
// MathNexus (lot 1g) — écrit par deploiement/serveur/08_mises_a_jour.sh ; lu après 50unattended-upgrades.
Unattended-Upgrade::Allowed-Origins {
        "${distro_id}:${distro_codename}-security";
        "${distro_id}ESMApps:${distro_codename}-apps-security";
        "${distro_id}ESM:${distro_codename}-infra-security";
};
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
CONF

cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
CONF

systemctl enable --now unattended-upgrades >/dev/null
# Essai à blanc : la configuration est lue sans erreur.
unattended-upgrade --dry-run >/dev/null
echo "Mises à jour de sécurité automatiques en service (redémarrage éventuel à 04 h 30)."
