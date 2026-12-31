#!/bin/bash
# Met la clé de l'API Claude dans le .env, après un essai réel (moins d'un centime), puis allume le hibou.
# Peut être relancé pour changer de clé ou de modèle.
# Usage, depuis le dossier du dépôt, SANS sudo :
#   bash deploiement/serveur/10_hibou.sh            règle la clé et le modèle, et allume
#   bash deploiement/serveur/10_hibou.sh eteindre   éteint tout de suite (la clé est gardée)
set -euo pipefail

DEPOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV="$DEPOT/.env"
erreur() { echo "$1" >&2; echo "Rien n'est changé." >&2; exit 1; }

[ -z "${SUDO_USER:-}" ] || erreur "Lancer sans sudo : bash deploiement/serveur/10_hibou.sh"
[ -f "$ENV" ] || erreur ".env introuvable ($ENV)."
case "${1:-}" in "" | eteindre) ;; *) erreur "Usage : bash deploiement/serveur/10_hibou.sh [eteindre]" ;; esac

# ecrire NOM=valeur… : remplace ces réglages dans un nouveau fichier privé (600), puis d'un coup.
ecrire() {
    umask 077
    TEMPORAIRE="$(mktemp "$DEPOT/.env.XXXXXX")"
    trap 'rm -f "$TEMPORAIRE"' EXIT
    local noms="" ligne
    for ligne in "$@"; do noms="$noms|${ligne%%=*}"; done
    sed -E "/^(${noms#|})=/d" "$ENV" > "$TEMPORAIRE"
    [ -z "$(tail -c 1 "$TEMPORAIRE")" ] || echo >> "$TEMPORAIRE"
    printf '%s\n' "$@" >> "$TEMPORAIRE"
    mv "$TEMPORAIRE" "$ENV"
}

cd "$DEPOT"
if [ "${1:-}" = eteindre ]; then
    ecrire "HIBOU_ACTIF=0"
    docker compose up -d api worker
    echo "Le hibou est éteint : les questions vont directement au prof."
    exit 0
fi

# -s : rien ne s'affiche quand tu colles la clé, c'est normal.
read -r -s -p "Clé API Claude (sk-ant-… ; rien ne s'affiche) : " CLE; echo
# sk-ant-usr… : clé personnelle ; sk-ant-api… : ancien format. D'autres peuvent venir : l'essai plus bas tranche.
case "$CLE" in
    sk-ant-oat*) erreur "C'est un jeton d'abonnement (sk-ant-oat), pas une clé API : crées-en une sur platform.claude.com." ;;
    sk-ant-admin*) erreur "C'est une clé d'administration (sk-ant-admin) : elle ne peut pas appeler Claude." ;;
    sk-ant-*) ;;
    *) erreur "Une clé API commence par « sk-ant- » ; le texte reçu fait ${#CLE} caractères (platform.claude.com, page Clés API)." ;;
esac
[[ "$CLE" =~ ^[A-Za-z0-9_-]{30,}$ ]] || erreur "Clé incomplète ou mal collée."

echo "Modèle : 1 = Sonnet 5.6 (conseillé), 2 = Haiku 5.5 (moins cher)."
read -r -p "Ton choix [1] : " CHOIX
case "${CHOIX:-1}" in
    1) MODELE=claude-sonnet-5-6 ;;
    2) MODELE=claude-haiku-5-5 ;;
    *) erreur "Réponds 1 ou 2." ;;
esac

# La clé passe par l'entrée standard de curl (-K -) : dans les arguments, elle serait visible avec « ps ».
echo "Essai de la clé…"
REPONSE="$(printf 'header = "x-api-key: %s"\n' "$CLE" | curl -sS -K - --max-time 60 -w '\n%{http_code}' \
    -H "content-type: application/json" -H "anthropic-version: 2023-06-01" \
    --data "{\"model\":\"$MODELE\",\"max_tokens\":200,\"messages\":[{\"role\":\"user\",\"content\":\"Réponds : oui\"}]}" \
    https://api.anthropic.com/v1/messages || true)"
CODE="${REPONSE##*$'\n'}"
case "$CODE" in
    200) echo "La clé et le modèle fonctionnent." ;;
    401 | 403) erreur "Claude refuse la clé ($CODE) : copie-la de nouveau, ou crées-en une autre." ;;
    404) erreur "Claude ne connaît pas le modèle $MODELE." ;;
    *)
        [[ "$REPONSE" != *"credit balance"* ]] || erreur "La clé est bonne, mais l'organisation n'a pas de crédits : vérifie la page Billing de platform.claude.com."
        [[ "$REPONSE" != *"anthropic-workspace-id"* ]] || erreur "Cette clé vaut pour toute l'organisation : crées-en une dont la portée est l'espace de travail « Default »."
        erreur "Claude n'a pas répondu comme prévu (code $CODE). Réessaie dans quelques minutes." ;;
esac

ecrire "IA_CLE=$CLE" "HIBOU_MODELE=$MODELE" "HIBOU_ACTIF=1"
docker compose up -d api worker
echo "Le hibou est allumé. Essaie-le d'abord toi-même : Mes études › une leçon › poser une question."
echo "Un élève n'y a accès qu'après l'accord de ses parents, noté dans Administration › Élèves."
echo "Pour l'éteindre : bash deploiement/serveur/10_hibou.sh eteindre"
