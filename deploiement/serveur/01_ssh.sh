#!/bin/bash
# Durcit SSH : connexion par clé seulement, jamais root, un seul compte autorisé.
# Usage : sudo bash deploiement/serveur/01_ssh.sh
# Rejouable. GARDER LA SESSION ACTUELLE OUVERTE et tester une nouvelle connexion dans un second
# terminal avant de la fermer : une erreur ici peut fermer la porte du serveur.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }
UTILISATEUR="${SUDO_USER:-}"
[ -n "$UTILISATEUR" ] && [ "$UTILISATEUR" != root ] || { echo "Lancer depuis ton compte (ubuntu) avec sudo, pas en root." >&2; exit 1; }

# Garde-fou : sans clé installée pour ce compte, couper les mots de passe nous enfermerait dehors.
CLES="$(getent passwd "$UTILISATEUR" | cut -d: -f6)/.ssh/authorized_keys"
if ! grep -qE '^(ssh-ed25519|ecdsa-sha2-|sk-|ssh-rsa) ' "$CLES" 2>/dev/null; then
    echo "Aucune clé publique dans $CLES : rien n'est changé." >&2
    exit 1
fi

DOSSIER="$(cd "$(dirname "$0")" && pwd)"
CIBLE=/etc/ssh/sshd_config.d/00-mathnexus.conf
install -d -m 0755 /etc/ssh/sshd_config.d
sed "s/__UTILISATEUR__/$UTILISATEUR/g" "$DOSSIER/sshd-mathnexus.conf" > "$CIBLE.nouveau"
chmod 0644 "$CIBLE.nouveau"
mv "$CIBLE.nouveau" "$CIBLE"

# Le fichier principal doit bien lire le dossier sshd_config.d (c'est le cas sur Ubuntu 24.04).
grep -qE '^Include /etc/ssh/sshd_config.d/\*\.conf' /etc/ssh/sshd_config \
    || { echo "sshd_config n'inclut pas sshd_config.d : à vérifier à la main." >&2; rm -f "$CIBLE"; exit 1; }

# Valider AVANT de recharger : une configuration invalide est retirée, sshd n'est pas touché.
install -d -m 0755 /run/sshd
if ! sshd -t; then
    echo "Configuration refusée par sshd : fichier retiré, rien n'a changé." >&2
    rm -f "$CIBLE"
    exit 1
fi

# Recharger : les sessions ouvertes restent ouvertes, les nouvelles suivent les nouvelles règles.
systemctl reload ssh 2>/dev/null || systemctl restart ssh

echo "SSH durci. Valeurs appliquées :"
sshd -T | grep -E '^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|authenticationmethods|allowusers|maxauthtries) '
echo
echo "Maintenant, SANS fermer cette session, teste depuis ton PC dans un second terminal :"
echo "  ssh $UTILISATEUR@<ip>                              doit marcher (clé)"
echo "  ssh -o PubkeyAuthentication=no $UTILISATEUR@<ip>   doit être refusé (Permission denied (publickey))"
