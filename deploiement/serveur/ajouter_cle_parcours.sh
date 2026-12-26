#!/bin/bash
# Ajoute une clé de déploiement pour UN dépôt de parcours, sans toucher aux clés des autres dépôts.
# Tire une clé au hasard, l'affiche UNE fois (à coller dans le secret MATHNEXUS_CLE_DEPLOIEMENT de ce dépôt
# sur GitHub), ajoute son empreinte SHA-256 à CLE_DEPLOIEMENT_SHA256 dans .env, puis redémarre l'API.
# Usage, depuis le dossier du dépôt, SANS sudo : bash deploiement/serveur/ajouter_cle_parcours.sh
# SANS_REDEMARRER=1 : ne pas relancer les conteneurs (tests).
set -euo pipefail

DEPOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV="$DEPOT/.env"
erreur() { echo "$1" >&2; exit 1; }

[ -z "${SUDO_USER:-}" ] || erreur "Lancer sans sudo : bash deploiement/serveur/ajouter_cle_parcours.sh"
[ -f "$ENV" ] || erreur ".env introuvable ($ENV)."

CLE="$(head -c 40 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')"
EMPREINTE="$(printf '%s' "$CLE" | sha256sum | cut -d' ' -f1)"

ACTUELLES="$(grep -E '^CLE_DEPLOIEMENT_SHA256=' "$ENV" | tail -n1 | cut -d= -f2- | tr -d "\"' \r")" || true
if [ -n "$ACTUELLES" ]; then
    NOUVELLES="$ACTUELLES,$EMPREINTE"
else
    NOUVELLES="$EMPREINTE"
fi

# Réécrit .env dans un fichier temporaire du même dossier (mêmes droits), puis le remplace d'un coup.
TEMPORAIRE="$(mktemp "$DEPOT/.env.XXXXXX")"
chmod 600 "$TEMPORAIRE"
grep -vE '^CLE_DEPLOIEMENT_SHA256=' "$ENV" > "$TEMPORAIRE" || true
echo "CLE_DEPLOIEMENT_SHA256=$NOUVELLES" >> "$TEMPORAIRE"
mv "$TEMPORAIRE" "$ENV"

NOMBRE="$(echo "$NOUVELLES" | tr ',' '\n' | grep -c .)"
echo "Empreinte ajoutée : $NOMBRE clé(s) acceptée(s), les anciennes restent valables."
if [ -z "${SANS_REDEMARRER:-}" ]; then
    (cd "$DEPOT" && docker compose up -d --wait api) > /dev/null
    echo "API redémarrée."
fi
echo
echo "Clé à coller dans GitHub (dépôt du parcours › Settings › Secrets and variables › Actions,"
echo "secret MATHNEXUS_CLE_DEPLOIEMENT). Elle ne sera plus jamais affichée :"
echo
echo "$CLE"
echo
