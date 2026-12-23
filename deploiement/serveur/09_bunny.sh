#!/bin/bash
# Met les trois réglages de Bunny Stream (vidéos) dans le .env, après avoir vérifié la clé auprès de Bunny,
# puis relance l'application. Peut être relancé pour changer de clé.
# Usage, depuis le dossier du dépôt, SANS sudo : bash deploiement/serveur/09_bunny.sh
set -euo pipefail

DEPOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV="$DEPOT/.env"
erreur() { echo "$1" >&2; echo "Rien n'est changé." >&2; exit 1; }

[ -z "${SUDO_USER:-}" ] || erreur "Lancer sans sudo : bash deploiement/serveur/09_bunny.sh"
[ -f "$ENV" ] || erreur ".env introuvable ($ENV)."

read -r -p "Video Library ID (page API de la bibliothèque) : " BIBLIOTHEQUE
[[ "$BIBLIOTHEQUE" =~ ^[0-9]+$ ]] || erreur "L'identifiant de la bibliothèque ne contient que des chiffres."

# -s : rien ne s'affiche quand tu colles la clé, c'est normal.
read -r -s -p "Clé API (page API ; rien ne s'affiche) : " CLE_API; echo
read -r -s -p "Clé des jetons (page Security, « Token authentication key ») : " CLE_JETON; echo
for cle in "$CLE_API" "$CLE_JETON"; do
    [[ "$cle" =~ ^[A-Za-z0-9-]{20,}$ ]] || erreur "Clé incomplète ou mal collée (lettres, chiffres et tirets seulement)."
done
[ "$CLE_API" != "$CLE_JETON" ] || erreur "Les deux clés sont identiques : la seconde se trouve dans la page Security."

# La clé passe par l'entrée standard de curl (-K -) : dans les arguments, elle serait visible avec « ps ».
CODE="$(printf 'header = "AccessKey: %s"\n' "$CLE_API" | curl -sS -K - -o /dev/null -w '%{http_code}' --max-time 20 \
    "https://video.bunnycdn.com/library/$BIBLIOTHEQUE/videos?itemsPerPage=1" || true)"
case "$CODE" in
    200) echo "Bunny accepte la clé API." ;;
    401 | 403) erreur "Bunny refuse la clé API ($CODE) : prends celle de la page API de CETTE bibliothèque, pas celle du compte." ;;
    404) erreur "Bunny ne connaît pas la bibliothèque $BIBLIOTHEQUE." ;;
    *) erreur "Bunny n'a pas répondu comme prévu (code $CODE). Réessaie dans quelques minutes." ;;
esac

# Nouveau fichier privé (600), puis remplacement d'un coup : jamais de .env à moitié écrit.
umask 077
TEMPORAIRE="$(mktemp "$DEPOT/.env.XXXXXX")"
trap 'rm -f "$TEMPORAIRE"' EXIT
sed -E '/^BUNNY_(BIBLIOTHEQUE|CLE_API|CLE_JETON)=/d' "$ENV" > "$TEMPORAIRE"
[ -z "$(tail -c 1 "$TEMPORAIRE")" ] || echo >> "$TEMPORAIRE"
printf 'BUNNY_BIBLIOTHEQUE=%s\nBUNNY_CLE_API=%s\nBUNNY_CLE_JETON=%s\n' "$BIBLIOTHEQUE" "$CLE_API" "$CLE_JETON" >> "$TEMPORAIRE"
mv "$TEMPORAIRE" "$ENV"

cd "$DEPOT"
docker compose up -d api worker beat
echo "C'est réglé. Dans l'application : Administration › Vidéos, envoie un petit fichier pour essayer."
echo "(La clé des jetons ne se vérifie qu'en regardant une vidéo.)"
