#!/bin/bash
# Fabrique le fichier .env du serveur : adresse sslip.io calculée depuis l'IP, secrets tirés au hasard,
# et seulement trois questions (téléphone, prénom et nom, mot de passe provisoire de l'admin).
# Usage, depuis le dossier du dépôt, SANS sudo : bash deploiement/serveur/05_env.sh
# Ne remplace jamais un .env existant (le mot de passe de PostgreSQL ne doit plus changer).
set -euo pipefail

DEPOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV="$DEPOT/.env"
erreur() { echo "$1" >&2; exit 1; }

# Avec sudo, le fichier appartiendrait à root et, lisible par son seul propriétaire, docker compose
# lancé depuis ton compte ne pourrait pas l'ouvrir (« open .env: permission denied »).
[ -z "${SUDO_USER:-}" ] || erreur "Lancer sans sudo : bash deploiement/serveur/05_env.sh"
[ ! -e "$ENV" ] || erreur ".env existe déjà ($ENV) : rien n'est changé. Pour le modifier : nano .env"

# IPv4 publique : l'adresse d'où part le trafic vers Internet (IP_SERVEUR permet de la donner soi-même).
IP="${IP_SERVEUR:-$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')}"
[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || erreur "IP introuvable. Relancer avec : IP_SERVEUR=<ip> bash $0"
DOMAINE="${IP//./-}.sslip.io"
echo "Adresse provisoire : https://$DOMAINE"
echo

read -r -p "Ton téléphone (admin), par exemple 775148833 : " TELEPHONE
[[ "$TELEPHONE" =~ ^\+?[0-9]{9,15}$ ]] || erreur "Téléphone invalide (chiffres seulement, + accepté au début)."

read -r -p "Ton prénom : " PRENOM
read -r -p "Ton nom : " NOM
for valeur in "$PRENOM" "$NOM"; do
    [ -n "$valeur" ] || erreur "Prénom et nom sont obligatoires."
    [[ "$valeur" != *[\"\$\\\`]* ]] || erreur "Caractères refusés dans le prénom ou le nom : \" \$ \\ \`"
done

# -s : rien ne s'affiche pendant la frappe (le mot de passe n'apparaît jamais à l'écran).
read -r -s -p "Mot de passe provisoire (12 caractères au moins, à changer à la 1re connexion) : " MDP; echo
read -r -s -p "Le même, encore une fois : " MDP2; echo
[ "$MDP" = "$MDP2" ] || erreur "Les deux mots de passe sont différents : rien n'est écrit."
[ "${#MDP}" -ge 12 ] || erreur "Mot de passe trop court (12 caractères au moins)."
[[ "$MDP" != *"'"* && "$MDP" != *" "* ]] || erreur "Mot de passe : ni apostrophe ni espace."

secret() { python3 -c "import secrets; print(secrets.token_urlsafe($1))"; }

# umask 077 : le fichier naît lisible par toi seul (chmod 600), même pendant son écriture.
umask 077
TEMPORAIRE="$(mktemp "$DEPOT/.env.XXXXXX")"
# Guillemets simples : Docker Compose lit la valeur telle quelle ($ et # compris).
# Guillemets doubles pour les noms : l'apostrophe (N'Diaye) y est permise.
cat > "$TEMPORAIRE" <<EOF
# Fabriqué par deploiement/serveur/05_env.sh le $(date '+%d/%m/%Y'). Secrets : ne jamais copier ce fichier.
DOMAINE=$DOMAINE
DJANGO_ALLOWED_HOSTS=$DOMAINE
DJANGO_CSRF_TRUSTED_ORIGINS=https://$DOMAINE
DJANGO_DEBUG=0
DJANGO_SECRET_KEY=$(secret 50)
DJANGO_SSL_REDIRECT=1
POSTGRES_PASSWORD=$(secret 32)
ADMIN_TELEPHONE=$TELEPHONE
ADMIN_PRENOM="$PRENOM"
ADMIN_NOM="$NOM"
ADMIN_MOT_DE_PASSE_PROVISOIRE='$MDP'
LIMITE_CONNEXION=5/min
LIMITE_INSCRIPTION=10/hour
MAX_SESSIONS_PAR_COMPTE=2
CLE_DEPLOIEMENT_SHA256=
EOF
mv "$TEMPORAIRE" "$ENV"
chmod 600 "$ENV"

echo
echo ".env créé (lisible par toi seul). Étape suivante : docker compose up -d --build"
