#!/bin/bash
# Pare-feu UFW : tout ce qui entre est refusé, sauf SSH (22, limité), HTTP (80) et HTTPS (443, TCP et UDP
# pour HTTP/3). Usage : sudo bash deploiement/serveur/02_pare_feu.sh   — rejouable : les règles sont
# remises à zéro puis réécrites, le résultat est toujours exactement celui-ci.
#
# Attention : Docker ouvre lui-même les ports qu'un conteneur publie, en passant AVANT UFW. UFW ne protège
# donc pas un port publié par erreur : c'est le test deploiement/tests/test_compose.py qui garantit que
# seul Caddy publie des ports (80 et 443). PostgreSQL et Redis ne sont joignables que depuis les conteneurs.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }
command -v ufw >/dev/null || apt-get install -y ufw

ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing
# « limit » : une adresse qui ouvre plus de 6 connexions en 30 secondes est bloquée un moment.
# La règle SSH est posée AVANT d'activer le pare-feu : la session en cours n'est pas coupée.
ufw limit 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP (Caddy, redirige vers HTTPS)'
ufw allow 443/tcp comment 'HTTPS (Caddy)'
ufw allow 443/udp comment 'HTTP/3 (Caddy)'
ufw --force enable

ufw status verbose
