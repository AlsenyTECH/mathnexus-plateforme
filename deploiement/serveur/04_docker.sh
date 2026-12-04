#!/bin/bash
# Installe Docker Engine et le plugin Compose depuis le dépôt officiel de Docker (versions à jour,
# contrairement au paquet docker.io d'Ubuntu), puis ajoute ton compte au groupe docker.
# Usage : sudo bash deploiement/serveur/04_docker.sh   — rejouable.
#
# Le groupe docker donne l'équivalent des droits root (un conteneur peut monter / ). Ton compte a déjà
# sudo : on ne donne pas plus qu'il n'a. Aucun autre compte ne doit entrer dans ce groupe.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }
UTILISATEUR="${SUDO_USER:-}"

if ! docker compose version >/dev/null 2>&1; then
    apt-get update
    apt-get install -y ca-certificates curl gnupg
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc

    # La clé téléchargée doit être celle que Docker publie (empreinte fixe depuis 2017) :
    # une clé différente = téléchargement altéré, on s'arrête.
    ATTENDUE=9DC858229FC7DD38854AE2D88D81803C0EBFCD88
    if ! gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc | grep -q "^fpr:::::::::$ATTENDUE:"; then
        echo "Empreinte de la clé Docker inattendue : arrêt." >&2
        rm -f /etc/apt/keyrings/docker.asc
        exit 1
    fi

    # shellcheck disable=SC1091
    CODE="$(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")"
    cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $CODE
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
    apt-get update
    apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

systemctl enable --now docker

if [ -n "$UTILISATEUR" ] && [ "$UTILISATEUR" != root ]; then
    usermod -aG docker "$UTILISATEUR"
    echo "$UTILISATEUR ajouté au groupe docker : se déconnecter puis se reconnecter pour que ce soit pris en compte."
fi

docker --version
docker compose version
