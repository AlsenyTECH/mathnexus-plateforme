#!/bin/bash
# Bascule de Vercel vers le serveur (lot 1f). Depuis le dossier du dépôt, SANS sudo (compte ubuntu, groupe docker) :
#
#   bash deploiement/serveur/bascule.sh domaine app.<domaine>
#       Le DNS de app.<domaine> doit déjà donner l'IP du serveur (et aucune adresse IPv6). Change DOMAINE,
#       DJANGO_ALLOWED_HOSTS et DJANGO_CSRF_TRUSTED_ORIGINS dans .env (copie de l'ancien), redémarre, attend le
#       certificat et vérifie le site en HTTPS ; en cas d'échec, remet l'ancien .env.
#   bash deploiement/serveur/bascule.sh essai-v1
#       Scénario de bout en bout de la V1 (frontend/e2e/v1.mjs) sur https://<DOMAINE>, dans un navigateur lancé
#       dans un conteneur jetable (Playwright). Comptes d'essai créés juste avant (mots de passe au hasard, jamais
#       affichés), effacés juste après, même en cas d'échec. Refusé si la base contient des données réelles.
#   bash deploiement/serveur/bascule.sh bilan    (adresse de la base Vercel demandée, rien ne s'affiche)
#       Ce que contient la base de Vercel (Neon) : nombres de lignes et verdict « données réelles ». Lecture seule.
#   bash deploiement/serveur/bascule.sh copier   (adresse de la base Vercel demandée, rien ne s'affiche)
#       Remplace la base du serveur par celle de Vercel : copie de sécurité de la base ET des fichiers du serveur,
#       export de Neon, site arrêté quelques minutes, import en une transaction, photos sorties de la base vers le
#       disque, contrôles (« rien à reprendre », verifier_fichiers, mêmes nombres de lignes que Neon), redémarrage.
#
# L'adresse de la base (DATABASE_URL_UNPOOLED du projet Vercel mathnexus-api) peut aussi arriver par l'entrée
# standard, depuis le PC :  ssh mathnexus "cd mathnexus-plateforme && bash deploiement/serveur/bascule.sh bilan" < neon.txt
# Elle ne passe jamais par la ligne de commande (visible dans la liste des processus) ni par un fichier du serveur.
set -euo pipefail
umask 077

DEPOT="${MATHNEXUS_DEPOT:-$(cd "$(dirname "$0")/../.." && pwd)}"
TRAVAIL="${MATHNEXUS_BASCULE:-$HOME/.mathnexus-bascule}"
VERROU="${MATHNEXUS_ETAT:-$HOME/.mathnexus-deploiement}/verrou"   # le même que deployer.sh : jamais en même temps
ATTENTE_SITE="${MATHNEXUS_ATTENTE_SITE:-180}"
NOM_VALIDE='^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'

refuser() { echo "Refusé : $1" >&2; exit 64; }
dire()    { echo "[bascule] $*"; }
erreur()  { echo "[bascule] $*" >&2; exit 1; }
noter()   { mkdir -p "$TRAVAIL"; echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$TRAVAIL/journal.log"; }

ACTION="${1:-}"
case "$ACTION:$#" in
    domaine:2)
        NOM="${2,,}"
        [[ "$NOM" =~ $NOM_VALIDE && "$NOM" != *.sslip.io ]] || refuser "nom de domaine invalide : « $2 » (par exemple app.exemple.com)" ;;
    essai-v1:1 | bilan:1 | copier:1) ;;
    *) refuser "demandes acceptées : domaine <nom> | essai-v1 | bilan | copier" ;;
esac
[ -z "${SUDO_USER:-}" ] || refuser "lancer sans sudo (compte ubuntu, qui est dans le groupe docker)."
cd "$DEPOT"
[ -f .env ] || erreur ".env absent de $DEPOT."
mkdir -p "$TRAVAIL" "$(dirname "$VERROU")"
chmod 700 "$TRAVAIL"

reglage() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d "'\""; }
site_repond() {   # $1 : nom ; certificat vérifié (pas de -k)
    local fin=$((SECONDS + ATTENTE_SITE))
    while [ $SECONDS -lt $fin ]; do
        if curl -fsS -o /dev/null --max-time 10 "https://$1/api/auth/session/" \
            && curl -fsS -o /dev/null --max-time 10 "https://$1/"; then return 0; fi
        sleep 5
    done
    return 1
}
pile_en_marche() { [ -n "$(docker compose ps --status running -q api)" ] || erreur "La plateforme ne tourne pas (docker compose ps) : rien n'est fait."; }

# Un seul changement à la fois : un déploiement (fusion dans main) attend la fin de la bascule, et inversement.
exec 9>"$VERROU"
flock -w 900 9 || erreur "Un déploiement est en cours : réessayer dans quelques minutes."

# --- domaine ---------------------------------------------------------------------------------------------------
if [ "$ACTION" = domaine ]; then
    IP="${IP_SERVEUR:-$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')}"
    [[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || erreur "IP du serveur introuvable. Relancer avec : IP_SERVEUR=<ip> bash $0 domaine $NOM"
    # Le DNS vu d'ici : la bonne IPv4, et aucune IPv6 (Let's Encrypt essaierait d'abord l'IPv6, ailleurs).
    V4="$(getent ahostsv4 "$NOM" 2>/dev/null | awk '{print $1}' | sort -u | paste -sd, -)"
    # ahostsv6 donne aussi l'IPv4 « déguisée » (::ffff:…) quand il n'y a pas d'IPv6 : on l'écarte.
    V6="$(getent ahostsv6 "$NOM" 2>/dev/null | awk '{print $1}' | grep -vi '^::ffff:' | sort -u | paste -sd, - || true)"
    [ "$V4" = "$IP" ] || erreur "Le DNS de $NOM donne « ${V4:-rien} » au lieu de $IP. Vérifier l'enregistrement A chez OVH, attendre
quelques minutes (propagation), puis relancer."
    [ -z "$V6" ] || erreur "$NOM a aussi une adresse IPv6 ($V6) : supprimer l'enregistrement AAAA chez OVH, puis relancer."

    ANCIEN="$(reglage DOMAINE)"
    COPIE="$TRAVAIL/env-avant-domaine-$(date -u +%Y%m%dT%H%M%SZ)"
    cp -p .env "$COPIE"
    chmod 600 "$COPIE"
    python3 -I - .env "$NOM" <<'PY'
import os, sys
chemin, nom = sys.argv[1], sys.argv[2]
valeurs = {"DOMAINE": nom, "DJANGO_ALLOWED_HOSTS": nom, "DJANGO_CSRF_TRUSTED_ORIGINS": f"https://{nom}"}
lignes, vus = [], set()
for ligne in open(chemin, encoding="utf-8").read().splitlines():
    cle = ligne.split("=", 1)[0]
    if cle in valeurs:
        if cle in vus:
            continue
        ligne, _ = f"{cle}={valeurs[cle]}", vus.add(cle)
    lignes.append(ligne)
lignes += [f"{cle}={v}" for cle, v in valeurs.items() if cle not in vus]
temporaire = chemin + ".nouveau"
with open(os.open(temporaire, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
    f.write("\n".join(lignes) + "\n")
os.replace(temporaire, chemin)
PY
    dire "Adresse : $ANCIEN → $NOM (ancien .env gardé dans $COPIE)"
    dire "Redémarrage de Caddy et de l'API, puis certificat Let's Encrypt (jusqu'à $ATTENTE_SITE s)"
    if docker compose up -d --wait && site_repond "$NOM"; then
        noter "domaine $ANCIEN -> $NOM réussi"
        dire "RÉUSSI : https://$NOM répond, certificat valide. L'ancienne adresse https://$ANCIEN ne sert plus."
        dire "GitHub (Settings → Environments → production) : variable URL_SITE = https://$NOM"
        dire "SERVEUR_KNOWN_HOSTS et SERVEUR_HOTE ne changent pas : GitHub joint le serveur par son IP ($IP)."
        exit 0
    fi
    cp -p "$COPIE" .env
    docker compose up -d --wait || true
    noter "domaine $ANCIEN -> $NOM échec (ancien .env remis)"
    erreur "https://$NOM ne répond pas (certificat ?) : ancien .env remis. Voir : docker compose logs web --tail 50"
fi

# --- essai-v1 --------------------------------------------------------------------------------------------------
if [ "$ACTION" = essai-v1 ]; then
    pile_en_marche
    NOM="$(reglage DOMAINE)"
    [[ "$NOM" =~ $NOM_VALIDE ]] || erreur "DOMAINE de .env n'est pas un nom (« $NOM ») : d'abord « bascule.sh domaine »."
    VERSION="$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["packages"]["node_modules/playwright-core"]["version"])' frontend/package-lock.json)"
    [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || erreur "Version de playwright-core illisible dans frontend/package-lock.json."
    ENV_ESSAI="$TRAVAIL/essai-v1.env"
    # shellcheck disable=SC2329  # appelée par « trap … EXIT »
    effacer_comptes() {
        rm -f "$ENV_ESSAI"
        docker compose exec -T api python manage.py preparer_essai_v1 --effacer || echo "[bascule] ATTENTION : comptes d'essai NON effacés : docker compose exec api python manage.py preparer_essai_v1 --effacer" >&2
    }
    dire "Comptes d'essai (mots de passe tirés au hasard, jamais affichés)"
    LIGNE="$(docker compose exec -T api python manage.py preparer_essai_v1 --production-avant-bascule)" \
        || erreur "Comptes d'essai refusés (voir ci-dessus) : la base contient sans doute déjà des données réelles."
    trap effacer_comptes EXIT
    LIGNE="$(printf '%s\n' "$LIGNE" | tr -d '\r' | grep -E '^MDP_ADMIN=' | tail -1)"
    [ -n "$LIGNE" ] || erreur "Réponse inattendue de preparer_essai_v1."
    { printf 'BASE=https://%s\n' "$NOM"; printf '%s\n' "$LIGNE" | tr ' ' '\n'; } > "$ENV_ESSAI"
    dire "Scénario V1 sur https://$NOM (Playwright $VERSION, conteneur jetable)"
    # --network host : le navigateur va sur le domaine par Internet, comme un élève (DNS, HTTPS, Caddy).
    if docker run --rm --network host --ipc host --env-file "$ENV_ESSAI" -e "VERSION=$VERSION" \
        -v "$DEPOT/frontend/e2e/v1.mjs:/e2e/v1.mjs:ro" -w /travail "mcr.microsoft.com/playwright:v$VERSION-noble" \
        bash -c 'npm init -y >/dev/null && npm install --silent --no-audit --no-fund "playwright-core@$VERSION" \
            && cp /e2e/v1.mjs . && CHROME="$(ls -d /ms-playwright/chromium-*/chrome-linux*/chrome | head -1)" \
            CAPTURES=/tmp/captures node v1.mjs'; then
        noter "essai-v1 https://$NOM réussi"
        dire "ESSAI V1 RÉUSSI sur https://$NOM. Comptes d'essai effacés à la sortie."
        exit 0
    fi
    noter "essai-v1 https://$NOM échec"
    erreur "Le scénario V1 a échoué (étape affichée ci-dessus). Comptes d'essai effacés à la sortie."
fi

# --- bilan et copier : l'adresse de la base de Vercel -------------------------------------------------------------
if [ -t 0 ]; then
    read -r -s -p "Adresse de la base Vercel (DATABASE_URL_UNPOOLED, rien ne s'affiche) : " NEON; echo
else
    NEON="$(tr -d '\r' | sed -E 's/^(DATABASE_URL(_UNPOOLED)?=)?"?//' | grep -E '^postgres(ql)?://' | head -n 1 || true)"
fi
NEON="${NEON//$'\r'/}"
NEON="${NEON#DATABASE_URL_UNPOOLED=}"
NEON="${NEON#\"}"; NEON="${NEON%\"}"
[[ "$NEON" =~ ^postgres(ql)?://[^@[:space:]]+@[a-z0-9.-]+\.neon\.tech(:[0-9]+)?/[A-Za-z0-9_]+(\?[^[:space:]]*)?$ ]] \
    || erreur "Adresse refusée : postgresql://…@….neon.tech/… attendue (Vercel → mathnexus-api → Settings →
Environment Variables → DATABASE_URL_UNPOOLED)."
# Un conteneur jetable de l'API, branché sur Neon (rien n'est démarré, rien n'est écrit sur Neon) ;
# -e DATABASE_URL sans valeur : la valeur vient de l'environnement de cette seule commande, jamais de la ligne
# de commande. Les autres commandes docker compose gardent la base du serveur.
sur_neon() { DATABASE_URL="$NEON" docker compose run --rm --no-deps -T -e DATABASE_URL -e DB_POOLER=1 api python manage.py "$@"; }

pile_en_marche
dire "Base de Vercel (Neon), lecture seule :"
sur_neon bilan_base || erreur "Base de Vercel injoignable ou illisible (adresse ? réseau ?)."
[ "$ACTION" = bilan ] && { noter "bilan Neon lu"; exit 0; }

# --- copier ----------------------------------------------------------------------------------------------------
MOMENT="$(date -u +%Y%m%dT%H%M%SZ)"
SECURITE="$TRAVAIL/avant-copie-$MOMENT"
EXPORT="$TRAVAIL/neon-$MOMENT.json"
mkdir -p "$SECURITE"
nettoyer() { rm -f "$EXPORT" "$TRAVAIL/neon-comptes.txt" "$TRAVAIL/serveur-comptes.txt"; docker compose up -d >/dev/null 2>&1 || true; }
trap nettoyer EXIT

sur_neon bilan_base --comptes > "$TRAVAIL/neon-comptes.txt" || erreur "Comptes de Neon illisibles."
dire "Copie de sécurité du serveur : base et fichiers → $SECURITE"
docker compose exec -T db pg_dump -U mathnexus -Fc mathnexus > "$SECURITE/base.dump" || erreur "pg_dump du serveur a échoué : rien n'est fait."
docker compose exec -T api tar -C /app/fichiers -cf - . > "$SECURITE/fichiers.tar" || erreur "Copie des fichiers impossible : rien n'est fait."
dire "Export de la base de Vercel"
sur_neon exporter_base > "$EXPORT" || erreur "Export de Neon impossible : rien n'est fait."
python3 -I -c 'import json, sys; assert isinstance(json.load(open(sys.argv[1])), list)' "$EXPORT" \
    || erreur "Export de Neon illisible : rien n'est fait."

dire "Site arrêté le temps de la copie (quelques minutes)"
docker compose stop web api
dire "Import (une seule transaction : au moindre échec, la base du serveur reste telle quelle)"
docker compose run --rm --no-deps -T api python manage.py importer_base --remplacer < "$EXPORT" \
    || erreur "Import refusé : base du serveur inchangée. Site redémarré tel qu'avant."
noter "copier : base du serveur remplacée par Neon (sécurité : $SECURITE)"
dire "Fichiers : ceux du serveur d'avant (gardés dans $SECURITE) laissent la place à ceux de Vercel"
docker compose run --rm --no-deps -T api find /app/fichiers -mindepth 1 -delete
docker compose run --rm --no-deps -T api python manage.py sortir_fichiers_de_la_base
RESTE="$(docker compose run --rm --no-deps -T api python manage.py sortir_fichiers_de_la_base --essai)"
echo "$RESTE"
[[ "$RESTE" == *"rien à reprendre"* ]] || erreur "Des fichiers sont restés en base : relancer « docker compose run --rm api python manage.py sortir_fichiers_de_la_base »."
docker compose run --rm --no-deps -T api python manage.py verifier_fichiers || erreur "verifier_fichiers a échoué."

docker compose run --rm --no-deps -T api python manage.py bilan_base --comptes > "$TRAVAIL/serveur-comptes.txt"
dire "Lignes par modèle : Vercel / serveur"
python3 -I - "$TRAVAIL/neon-comptes.txt" "$TRAVAIL/serveur-comptes.txt" <<'PY' || erreur "Nombres de lignes différents : voir ci-dessus."
import sys
lire = lambda chemin: dict(l.split("|", 1) for l in open(chemin).read().split() if "|" in l)
neon, serveur = lire(sys.argv[1]), lire(sys.argv[2])
ecarts = 0
for modele in neon:
    n, s = int(neon[modele]), int(serveur.get(modele, -1))
    # Le journal d'audit gagne une ligne quand les photos sortent de la base : jamais moins.
    juste = s >= n if modele == "comptes.journalaudit" else s == n
    ecarts += not juste
    print(f"  {modele:<32} {n:>7} {s:>7}{'' if juste else '   ≠'}")
sys.exit(1 if ecarts else 0)
PY

dire "Redémarrage de la plateforme"
docker compose up -d --wait || erreur "La plateforme ne redémarre pas : docker compose logs api --tail 50"
NOM="$(reglage DOMAINE)"
site_repond "$NOM" || erreur "https://$NOM ne répond pas après la copie."
noter "copier réussi"
dire "COPIE RÉUSSIE : la base de Vercel tourne sur https://$NOM. Tout le monde se reconnecte une fois."
dire "Copie de sécurité du serveur d'avant : $SECURITE (à effacer quand tout est vérifié)."
