#!/bin/bash
# Vérifie le serveur de production, point par point. Ne modifie rien.
# Usage (depuis le dossier du dépôt sur le serveur) : sudo bash deploiement/serveur/verifier_serveur.sh
# Code de sortie 0 si tout est bon ; sinon la liste des ÉCHEC.
set -eu
export LC_ALL=C   # tri et comparaisons identiques quelle que soit la langue du système

DEPOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$DEPOT"
ECHECS=0
ok()    { printf '  OK      %s\n' "$1"; }
echec() { printf '  ÉCHEC   %s\n' "$1"; ECHECS=$((ECHECS + 1)); }
attention() { printf '  ATTENTION %s\n' "$1"; }
verifier() { if eval "$2" >/dev/null 2>&1; then ok "$1"; else echec "$1"; fi; }

[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }

echo "SSH"
SSHD_T="$(sshd -T 2>/dev/null)"
for attendu in "permitrootlogin no" "passwordauthentication no" "kbdinteractiveauthentication no" \
               "pubkeyauthentication yes" "authenticationmethods publickey"; do
    if grep -qx "$attendu" <<<"$SSHD_T"; then ok "$attendu"; else echec "$attendu"; fi
done

echo "Pare-feu"
verifier "UFW actif" "ufw status | grep -q '^Status: active'"
verifier "entrées refusées par défaut" "ufw status verbose | grep -q 'deny (incoming)'"
OUVERTS="$(ufw status | awk '/ALLOW|LIMIT/ {print $1}' | sort -u | tr '\n' ' ')"
if [ "$OUVERTS" = "22/tcp 443/tcp 443/udp 80/tcp " ]; then ok "ouverts : 22/tcp 80/tcp 443/tcp 443/udp"
else echec "ouverts : $OUVERTS(attendu : 22/tcp 80/tcp 443/tcp 443/udp)"; fi

# Docker passe avant UFW : on regarde donc aussi ce qui écoute réellement hors de la machine.
echo "Ports en écoute sur le réseau (hors 127.0.0.1 et ::1)"
publics() { ss -H "-${1}ln" | awk '{print $4}' | grep -vE '^(127\.|\[::1\]|\[::ffff:127\.)' | sed -E 's/.*:([0-9]+)$/\1/' | sort -un | tr '\n' ' '; }
TCP="$(publics t)"
INCONNUS="$(tr ' ' '\n' <<<"$TCP" | grep -v '^$' | grep -vxE '22|80|443' | tr '\n' ' ' || true)"
if [ -z "${INCONNUS// /}" ]; then ok "TCP : $TCP"; else echec "TCP inattendus : $INCONNUS"; fi
UDP="$(publics u)"
AUTRES="$(tr ' ' '\n' <<<"$UDP" | grep -v '^$' | grep -vx '443' | tr '\n' ' ' || true)"
[ -z "${AUTRES// /}" ] || attention "UDP hors 443 : $AUTRES(bloqués par UFW ; à identifier avec : sudo ss -ulnp)"

echo "Mémoire"
verifier "swap /swapfile actif" "swapon --show=NAME --noheadings | grep -qx /swapfile"
verifier "swap d'au moins 2 Go" "[ \"\$(swapon --show=SIZE --bytes --noheadings | head -1)\" -ge 2000000000 ]"
verifier "swappiness = 10" "[ \"\$(sysctl -n vm.swappiness)\" = 10 ]"
verifier "swap réactivé au démarrage (fstab)" "grep -qE '^/swapfile[[:space:]]' /etc/fstab"

echo "Fichier .env"
if [ -f .env ]; then
    verifier ".env en 600 (lisible par son seul propriétaire)" "[ \"\$(stat -c %a .env)\" = 600 ]"
    verifier ".env n'appartient pas à root" "[ \"\$(stat -c %U .env)\" != root ]"
    verifier "DJANGO_DEBUG=0" "grep -qx 'DJANGO_DEBUG=0' .env"
    DOMAINE="$(grep -E '^DOMAINE=' .env | tail -1 | cut -d= -f2-)"
else
    echec ".env absent"; DOMAINE=""
fi

echo "Conteneurs"
for s in db redis api worker beat web; do
    verifier "$s en marche" "[ -n \"\$(docker compose ps --status running -q $s)\" ]"
done
verifier "Redis persistant (appendonly yes)" \
    "docker compose exec -T redis redis-cli CONFIG GET appendonly | tail -1 | grep -qx yes"
verifier "fichiers des devoirs : dossier privé (mathnexus, 700)" \
    "[ \"\$(docker compose exec -T api stat -c %U:%a /app/fichiers)\" = mathnexus:700 ]"
verifier "fichiers des devoirs : chaque photo et chaque sujet a son fichier" \
    "docker compose exec -T api python manage.py verifier_fichiers"
if docker compose exec -T api python manage.py check --deploy --fail-level WARNING >/tmp/check_deploy.txt 2>&1; then
    ok "manage.py check --deploy sans avertissement"
else
    echec "manage.py check --deploy (détail : /tmp/check_deploy.txt)"
fi

echo "HTTPS ($DOMAINE)"
if [ -n "$DOMAINE" ] && [ "${DOMAINE#:}" = "$DOMAINE" ]; then
    # curl vérifie le certificat : s'il répond, le certificat est valide pour ce nom.
    verifier "page d'accueil en HTTPS (certificat valide)" "curl -fsS -o /dev/null https://$DOMAINE/"
    verifier "API en HTTPS" "curl -fsS -o /dev/null https://$DOMAINE/api/auth/session/"
    verifier "HTTP redirigé vers HTTPS" \
        "curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' http://$DOMAINE/ | grep -qE '^30[18] https://'"
    ENTETES="$(curl -sSI "https://$DOMAINE/" || true)"
    for e in strict-transport-security content-security-policy x-content-type-options; do
        if grep -qi "^$e:" <<<"$ENTETES"; then ok "en-tête $e"; else echec "en-tête $e"; fi
    done
else
    echec "DOMAINE n'est pas un nom (valeur : « $DOMAINE »)"
fi

echo "Déploiement automatique (lot 1d)"
COMMANDE=/usr/local/sbin/mathnexus-deployer
UTILISATEUR="${SUDO_USER:-ubuntu}"
CLES="$(getent passwd "$UTILISATEUR" | cut -d: -f6)/.ssh/authorized_keys"
verifier "script installé, à root, modifiable par root seul" \
    "[ \"\$(stat -c %U:%G:%a $COMMANDE)\" = root:root:755 ]"
verifier "script installé identique à celui du dépôt (sinon : sudo bash deploiement/serveur/06_deploiement.sh <clé>)" \
    "cmp -s $COMMANDE deploiement/serveur/deployer.sh"
LIGNES_GITHUB="$(grep -c ' github-actions-deploiement$' "$CLES" 2>/dev/null || true)"
if [ "${LIGNES_GITHUB:-0}" -eq 1 ]; then ok "une seule clé de GitHub"; else echec "clés de GitHub : ${LIGNES_GITHUB:-0} (1 attendue)"; fi
verifier "clé de GitHub limitée (restrict + commande forcée)" \
    "grep ' github-actions-deploiement\$' '$CLES' | grep -q '^restrict,command=\"$COMMANDE\" ssh-ed25519 '"
# Le dépôt appartient à ubuntu : git refuse de le lire en root (« dubious ownership »), d'où sudo -u.
verifier "dépôt sans modification faite à la main" \
    "[ -z \"\$(sudo -u $UTILISATEUR git status --porcelain --untracked-files=no)\" ]"

echo "Sauvegarde chiffrée vers B2 (lot 1e)"
for nom in sauvegarder restaurer; do
    installe="/usr/local/sbin/mathnexus-$nom"
    verifier "$installe à root, identique au dépôt (sinon : sudo bash deploiement/serveur/07_sauvegarde.sh <clé>)" \
        "[ \"\$(stat -c %U:%G:%a $installe)\" = root:root:755 ] && cmp -s $installe deploiement/serveur/$nom.sh"
done
REGLAGES=/etc/mathnexus-sauvegarde
verifier "réglages lisibles par root seul ($REGLAGES en 700, fichiers en 600)" \
    "[ \"\$(stat -c %U:%a $REGLAGES)\" = root:700 ] && [ -z \"\$(find $REGLAGES -type f ! -perm 600)\" ]"
verifier "clé publique age présente" "grep -qE '^age1[02-9ac-hj-np-z]{58}\$' $REGLAGES/destinataire.txt"
# La clé privée ne doit exister que sur le PC d'Alseny : on en cherche une trace dans les endroits habituels.
TRACES="$(find /etc /root /home /tmp -xdev -type f -size -16k -exec grep -lE 'AGE-SECRET-KEY-1[0-9A-Z]{58}' {} + 2>/dev/null || true)"
if [ -z "$TRACES" ]; then ok "aucune clé privée age sur le serveur"; else echec "clé privée age trouvée (à effacer avec shred -u) : $TRACES"; fi
verifier "minuterie active (chaque nuit)" \
    "systemctl is-enabled -q mathnexus-sauvegarde.timer && systemctl is-active -q mathnexus-sauvegarde.timer"
verifier "dernier passage sans erreur (sinon : journalctl -u mathnexus-sauvegarde -n 50)" \
    "! systemctl is-failed -q mathnexus-sauvegarde.service"
DERNIERE="$(cat /var/lib/mathnexus-sauvegarde/derniere_reussite 2>/dev/null || true)"
# 2026-12-05T033000Z → 2026-12-05T03:30:00Z, que date sait lire.
DERNIERE_LISIBLE="$(sed -E 's/T([0-9]{2})([0-9]{2})([0-9]{2})Z$/T\1:\2:\3Z/' <<<"$DERNIERE")"
if [ -n "$DERNIERE" ] && [ $(( $(date +%s) - $(date -d "$DERNIERE_LISIBLE" +%s 2>/dev/null || echo 0) )) -lt $((26 * 3600)) ]; then
    ok "dernière sauvegarde réussie il y a moins de 26 h ($DERNIERE)"
else
    echec "dernière sauvegarde réussie : ${DERNIERE:-aucune} (plus de 26 h, ou jamais)"
fi

echo "Mises à jour de sécurité automatiques (lot 1g)"
verifier "unattended-upgrades actif (sinon : sudo bash deploiement/serveur/08_mises_a_jour.sh)" \
    "systemctl is-enabled -q unattended-upgrades && systemctl is-active -q unattended-upgrades"
verifier "réglages MathNexus : sécurité seulement, redémarrage à 04 h 30" \
    "grep -q 'Automatic-Reboot-Time \"04:30\"' /etc/apt/apt.conf.d/52mathnexus-mises-a-jour"
verifier "passage quotidien activé" "grep -q 'Unattended-Upgrade \"1\"' /etc/apt/apt.conf.d/20auto-upgrades"

echo
if [ "$ECHECS" -eq 0 ]; then echo "Tout est bon."; else echo "$ECHECS vérification(s) en échec."; exit 1; fi
