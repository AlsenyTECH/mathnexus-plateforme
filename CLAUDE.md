# CLAUDE.md — mathnexus-plateforme

À lire au début de chaque conversation. À mettre à jour à la fin de chaque session (« État », « Feuille de route V1 » et « Journal »).

## But

La plateforme à comptes de Mathnexus Education (chantier 1 du skill projet-dev) : chaque élève arrive dans sa
classe et n'y voit que ses ressources (parcours, séance du jour, évaluations, progression) ; les parcours arrivent
en **paquets** construits par le moteur de contenu (`AlsenyTECH/mathnexus-moteur`). Noyau commun réutilisé plus
tard par SANGEL.

- **Seule référence de conception** (depuis le 03/12/2026) : document « Dev-app — organisation et travail restant
  (MathNexus) », dans le projet Claude *dev-app* : organisation, état de départ, travail restant en lots, V2 et V3.
  Les anciens documents de conception ont été supprimés volontairement : ne pas les citer ni les recréer.
- Pilote côté élèves et prof : skill `cours-classe`.
- **Version 1 = pilote** : une classe (Terminale S2, maths) et le parcours prépa (ECG1), tout gratuit.
- Données d'élèves : aucun prénom d'élève réel dans le code, les tests ni la documentation (comptes d'essai neutres).

Alseny construit pour apprendre : il lance lui-même le code et les tests. Expliquer chaque choix, surtout en React,
en JavaScript et pour Celery.

## Stack

| Partie | Choix |
| --- | --- |
| Backend | Django 5.1 + Django REST Framework, Python 3.13, pytest ; sessions par cookie + CSRF, Argon2id |
| Base | PostgreSQL 16 en production (`DATABASE_URL`), SQLite par défaut en local |
| Front | React 19 + TypeScript + Vite ; React Router, `fetch`, KaTeX, DOMPurify. Volontairement simple : pas de gestionnaire d'état ni de bibliothèque de composants |
| Composants partagés avec le moteur | `frontend/src/partages/` : JavaScript **sans dépendance**, typé par JSDoc (`// @ts-check`, `allowJs` + `checkJs`) |
| Tests front | Vitest + Testing Library ; bout en bout (Chrome) : `frontend/e2e/scenario.mjs` (parcours complet), `frontend/e2e/evaluation.mjs` (évaluations), `frontend/e2e/devoirs.mjs`, `frontend/e2e/v1.mjs` (V1 complète) |
| CI | GitHub Actions (`.github/workflows/tests.yml`) : pytest sur SQLite **et** PostgreSQL 16, tests de l'outil de conversion, `manage.py check --deploy`, `tsc -b`, Vitest, build |
| Hébergement | Serveur Contabo (UE) : Docker Compose (API gunicorn, PostgreSQL 16, Redis, Caddy qui sert le front et le HTTPS automatique ; worker Celery et Celery Beat au lot 6), `https://app.<domaine>`, déploiement par GitHub Actions (lot 1d), sauvegarde quotidienne chiffrée vers B2 (lot 1e) |
| Ancien hébergement | Vercel (projets `mathnexus` et `mathnexus-api`, base Neon de l'intégration Vercel) : **en pause** depuis le lot 1f, code retiré ; ni les projets ni la base ne sont supprimés (seulement avec l'accord explicite d'Alseny) |

**Décision (26/11/2026)** : Vercel avait été validé par erreur ; la cible était le serveur Docker Compose du skill
projet-dev (Vercel ne fait tourner ni worker Celery ni tâches planifiées). Bascule faite au lot 1f ; le code propre
à Vercel (`vercel.json`, `vercel_build.py`, `pyproject.toml`, `SANS_SERVEUR`, cache en base, `FICHIERS_EN_BASE`,
colonne `donnees`, `sortir_fichiers_de_la_base`) a été retiré. **Ne rien ajouter qui dépende de Vercel.**

## Commandes

Alseny travaille sous **Windows** (invite de commandes), un `.venv` par dépôt, plateforme locale **sans Docker**, SQLite.

```bat
cd backend
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
set DJANGO_DEBUG=1
python manage.py migrate
python manage.py createsuperuser          :: téléphone (775148833 ou +221775148833), prénom, nom
python -m pytest                          :: tests (SQLite)
python -m pytest ..\outils\tests          :: test de l'outil de conversion
python manage.py runserver                :: http://localhost:8000 ; admin Django : /gestion/
python manage.py importer_paquet chemin\paquet.zip [--publier]
python manage.py preparer_demo            :: classe « Démo évaluations » + parcours d'essai + un élève
python manage.py paquet_exemple %TEMP%\exemple-format2.zip

cd frontend
npm install
npm run dev        :: http://localhost:5173, relaie /api vers Django
npm test           :: Vitest
npx tsc -b         :: typage (y compris src/partages/*.js)
npm run build      :: construction
npm run e2e        :: scénario de bout en bout
```

Linux : `python3 -m venv .venv && source .venv/bin/activate`, `export DJANGO_DEBUG=1` ; mêmes tests sur PostgreSQL
avec `TEST_DATABASE_URL=postgres://… python -m pytest`.
Bout en bout des évaluations : `frontend/e2e/evaluation.mjs` avec `GROUPE=<id affiché par preparer_demo>`.

Docker : `docker-compose.yml` est le fichier de **production** (réglé par `.env`). Mise en service du serveur :
`deploiement/README.md` ; vérification : `sudo bash deploiement/serveur/verifier_serveur.sh` ; tests :
`python -m pytest deploiement/tests` (sautés sans Docker ni `sshd`). Essai local : `DOMAINE=:80`, `PORT_HTTP=8080`,
`DJANGO_SSL_REDIRECT=0` dans `.env`, puis `docker compose up --build` → http://localhost:8080.

Convertir un parcours « cahier » actuel en paquet, puis l'importer (pont provisoire en attendant le moteur) :

```bash
python3 outils/convertir_parcours.py chemin/nombres-complexes.html --slug nombres-complexes \
    --titre "Nombres complexes" --matiere Mathématiques --cycle lycee --public carte -o nc.zip
cd backend && python manage.py importer_paquet ../nc.zip --publier
```

Commandes de gestion : `initialiser_plateforme` (lancée par `demarrer.sh` à chaque démarrage), `importer_paquet`,
`preparer_demo`, `paquet_exemple`, `verifier_fichiers` (lecture seule : chaque photo et sujet
retrouve son fichier ; lancée par l'essai de restauration), `bilan_base [--comptes]`, `exporter_base`,
`importer_base --remplacer` (copie d'une base, lot 1f ; resserviront pour un changement de serveur),
`preparer_essai_v1 [--effacer]` (comptes d'essai de `e2e/v1.mjs`, utilisée par `deploiement/serveur/bascule.sh essai-v1`).

## Organisation

```
backend/
  config/          réglages (tout par variables d'environnement, voir .env.example), URL (toutes sous /api/,
                   admin Django sous /gestion/)
  comptes/         Utilisateur (téléphone normalisé +221…), appareils, journal d'audit, inscription, connexion, validation
  organisations/   Organisation, AnneeScolaire, Groupe, Inscription ; acces.py = le périmètre de chaque compte
  contenus/        Parcours, versions, parties, étapes, rattachements ; acces.py = ouverture et niveau d'accès
                   paquet.py + FORMAT_PAQUET.md = LE CONTRAT avec le moteur ; exemple.py = parcours d'essai (format 2)
  progression/     étapes ouvertes et validées par élève (clés stables)
  evaluations/     Evaluation, Question (importées), Tentative, Reponse (temps par question) ;
                   tentatives.py = les règles (échéance, temps plafonné, correction) ; vues.py = l'API
  devoirs/         Devoir, Rendu, Photo, PieceJointe ; regles.py = qui voit quoi ; stockage.py = dossier privé
                   (FICHIERS_RACINE) ; fichiers.py = écrire / servir / effacer (seul endroit qui touche au disque) ;
                   metadonnees.py = photos sans EXIF/XMP ; photos.py = types et tailles
frontend/src/
  api/             client (cookie + CSRF ; GET, POST, PUT, PATCH, DELETE) et types
  pages/           Entree (connexion, inscription…), Eleve (lecteur), Prof, Admin
  lecteur/         Contenu.tsx (HTML nettoyé + composants), composants.ts (registre data-composant),
                   evaluation.ts (évaluations à barème des pages cahier, format 1), figures, KaTeX
  partages/        evaluation.js + evaluation.css : COPIÉS PAR LE MOTEUR (voir Conventions)
  style/           cahier.css (application), blocs.css (blocs des fragments du moteur, limités à .lbody)
outils/            convertir_parcours.py (pages cahier → paquet ; à retirer après la migration de Terminale et de la prépa)
deploiement/       README.md (mise en service, section 6 = déploiement automatique), serveur/ (01_ssh, 02_pare_feu,
                   03_swap, 04_docker, 05_env, 06_deploiement, 07_sauvegarde, deployer = commande forcée de GitHub,
                   sauvegarder et restaurer (lot 1e), unités systemd de la sauvegarde, bascule (lot 1f : domaine, essai-v1),
                   verifier_serveur),
                   ESSAIS_RESTAURATION.md (journal des essais de restauration),
                   tests/ (compose, SSH par le vrai sshd, .env, deployer.sh, clé limitée avec un vrai sshd, workflows,
                   sauvegarde, installation de la sauvegarde, restauration)
.github/workflows/ tests.yml (CI ; tâche « deployer » après une CI verte sur main), deployer.yml (déployer / revenir)
```

Le découpage cible du skill projet-dev (`comptes`, `scolarite`, `contenus`, `progression`, `evaluations`, `systeme`,
puis `ia` et `offres`) n'est pas appliqué tel quel : `organisations` joue le rôle de `scolarite` ; `systeme` reste
à créer (avec Celery).

## Contrat avec le moteur de contenu

`backend/contenus/FORMAT_PAQUET.md` et `backend/contenus/paquet.py` (`lire_paquet`) **font autorité** sur le format
des paquets (format 3 depuis le lot 13, `FORMAT_ACTUEL` ; les formats 1 et 2 restent acceptés). Le moteur produit exactement ce
format et vérifie ses paquets avec une copie exacte de `paquet.py` (son `controle.py`, surveillé par empreinte et
par sa tâche CI `contrat`). Toute évolution du format commence **ici** : spécification, validation, tests,
`FORMAT_ACTUEL` augmenté, anciens formats toujours acceptés ; puis le moteur recopie `paquet.py`.

## Conventions

- Code, noms, messages et tests en **français**.
- **Accès** : `organisations/acces.py` est le seul endroit qui décide de ce qu'un compte voit ; `contenus/acces.py`
  ajoute l'ouverture et le niveau d'accès. Toute nouvelle vue part de `groupes_visibles` / `groupes_enseignes`
  (ou de `contenus.vues._contexte`) ; hors périmètre → **404** (on ne révèle pas l'existence). Chaque règle d'accès
  a un test qui échoue si on la casse.
- Un module ne touche pas directement aux tables d'un autre ; clés publiques en UUID.
- Paquets : `slug` et `cle` d'étape **stables** d'une version à l'autre (la progression y est accrochée). Aucun
  script, `on…`, `javascript:` dans les fragments : contrôle serveur à l'import **et** DOMPurify côté front.
- `construire_paquet` est reproductible (ZIP stocké, dates 1980-01-01, `manifeste.json` d'abord, puis trié).
- **Composants partagés** (`frontend/src/partages/`) : interface `monter(element, donnees, services) → demonter`.
  Aucun import, aucune dépendance ; tout ce qui dépend de l'hôte passe par `services` (API ici, correction locale
  sur le site public). La plateforme est la référence ; le moteur en garde une copie exacte surveillée par empreinte.
  Changer un de ces fichiers = prévenir le moteur.
- Évaluations : **jamais** `bonnes`, `explication`, `juste` ni score dans une réponse avant la fin de la tentative
  (`test_rien_de_la_correction_avant_la_fin`). Échéance et score calculés par le serveur.
- Secrets jamais dans le dépôt : `.env` du serveur (600, ignoré par git), secrets de l'environnement GitHub
  `production`. La clé de déploiement du moteur n'est stockée que par son empreinte (`CLE_DEPLOIEMENT_SHA256`).
- Toute modification de l'API : mettre à jour le tableau des routes du `README.md`.
- Pas de dépendance ajoutée sans en parler.
- **Checklist sécurité à chaque fonctionnalité** (skill projet-dev) : droits vérifiés côté serveur avec un test qui
  les casse ; entrées validées ; CSRF ; XSS ; secrets hors dépôt ; journal d'audit des actions sensibles ; données
  de mineurs minimales (téléphone parent obligatoire, consentement). Référence : OWASP ASVS niveau 2.

## État (au 06/12/2026)

- **Phase 1 faite** (comptes et classes, contenus et progression, application React) :
  - comptes par téléphone (format international), Argon2id, statuts en attente / actif / suspendu / archivé ;
  - inscription avec code de classe, validation par l'admin, import de listes (mot de passe provisoire, changement obligatoire) ;
  - sessions par cookie HttpOnly + CSRF, 5 connexions/min, 2 appareils max, journal d'audit ;
  - import de paquets (admin ou clé de déploiement), versions brouillon → aperçu → publication ;
  - parcours partagés entre classes, ouverture progressive par le prof, accès public / inscrit / premium, vitrine publique ;
  - progression par étape, tableau du prof ; front élève, prof, admin, pages chargées à la demande.
- **M4-a faite** (PR #1, fusionnée le 27/11/2026) : correctifs M3 (numéro sans `+221` dans l'admin et
  `createsuperuser`, `construire_paquet` reproductible) ; **format 2** (évaluations en données) ; module
  `evaluations` (import, API des tentatives, admin) ; composant évaluation partagé dans le lecteur ; style des blocs
  des fragments ; `preparer_demo`, `paquet_exemple`, `e2e/evaluation.mjs`. 173 tests serveur, 29 tests Vitest.
  Preuves faites dans la session (Linux) : scénario e2e (réponses, reprise, correction 2/3, chronomètre) ; temps par
  question en base ; paquet de Complexité v0.3.0 importé ; paquet d'essai : 4 725 octets, empreinte `389c1f16…7f253f`.
- **V1 utilisable (branche `v1-devoirs`)** :
  - 14 parcours préchargés (`backend/contenus_initiaux/`, reconstruits par `outils/construire_paquets.sh`) :
    prépa (3), Terminale (complexes, étude de fonction, physique P1, P2), M1 MCS (Complexité, Fondements 0–4,
    Réseau & Sécurité). Tout gratuit. Vidéos et images restent sur GitHub Pages (`--base-url`).
  - `preparer_pilote` (lancée au déploiement) crée « Parcours prépa », « Terminale S2 » et « M1 MCS — Alseny »
    (privée, l'admin y est inscrit comme élève) et y rattache les parcours. Une ancienne classe « Prépa ECG1 — … »
    (cycle prépa, seule de son espèce) est renommée sur place en « Parcours prépa » : même code, mêmes élèves,
    une entrée `classe_renommee` au journal d'audit, sans l'ancien nom.
  - Module `devoirs` : le prof donne un travail (libre, étape ou évaluation, à la classe ou à un élève, date limite) ;
    l'élève répond (texte + photos) ; le prof corrige (note, mot, correction, photos) et rend ; liste « À corriger ».
    Photos : sur le disque du serveur depuis le lot 1c (en base sur Vercel, faute de disque).
  - Espace prof / Espace élève dans le menu ; page Contenus expliquée (rien à importer pour commencer).
  - Preuve : `frontend/e2e/devoirs.mjs` passé de bout en bout (donner → rendre avec photo → corriger → lire).
  - Limite connue : les QCM et autocorrections écrits en JavaScript dans les pages physique et Fondements
    s'affichent sans correction automatique (à porter au format 2 par le moteur).
- **V1 terminée** (branche `v1-fin`, PR #6 fusionnée dans `main` le 28/11/2026) :
  - **séance du jour** en tête de la classe de l'élève (devoirs dus, révisions du carnet, étapes suivantes) ;
  - **évaluations du jour chronométrées** : devoir avec `duree_min`, sujet caché jusqu'à « Commencer », chronomètre,
    rendu hors temps signalé ; **sujet joint** en photo ou PDF ; formules KaTeX dans les consignes et les copies ;
  - **carnet d'erreurs** (`evaluations.EntreeCarnet`) : questions ratées des évaluations format 2, révisions à
    1, 3, 7 jours, maîtrisée après 3 réussites ; synchronisé à la lecture (pas de tâche planifiée sur Vercel) ;
  - **suivi** (app `suivi`, rien de stocké) : tableau de classe, fiche élève, **bilan parent** prêt pour WhatsApp ;
  - **correction rapide** : stylo sur la photo de la copie, commentaires réutilisables, « copie suivante » ;
  - **WhatsApp en un clic** (annonce d'un devoir, bilan au parent, mot de passe à l'élève) ;
  - **mot de passe oublié** : l'admin donne un mot de passe provisoire depuis la fiche élève ;
  - QCM d'auto-vérification et onglets des pages Fondements / Réseau & Sécurité de nouveau interactifs.
  - Preuves : 15 tests serveur (`suivi/tests`), 34 Vitest, `e2e/v1.mjs` passé de bout en bout.
  - Hors V1 réalisée : la mise en ligne sur un serveur (étape 5) attend qu'Alseny commande le serveur.
- **Étape 1 de la feuille de route faite** : `claude-md` et `m4a-evaluations` fusionnées dans `main`.
- **Lot 0 (ménage, 03/12/2026)** : README à jour (V1, tests, fonctionnalités faites) ; classe prépa renommée
  « Parcours prépa » ; scripts e2e sur des comptes d'essai neutres ; renvois aux anciens documents remplacés par le
  document Dev-app. **203 tests serveur** (SQLite) + 1 pour l'outil, **34 Vitest**, `tsc -b` sans erreur.
  Les 7 branches fusionnées (`claude-md`, `correctif-relais`, `m4a-evaluations`, `mdp-provisoire`,
  `qcm-interactifs`, `v1-devoirs`, `v1-fin`) sont toutes ancêtres de `main` ; leur suppression sur GitHub reste à
  faire par Alseny (refusée depuis la session Claude).
- [x] **Lot 1a (choix du serveur, 04/12/2026)** : Contabo Cloud VPS 4 (4 vCPU, 8 Go, 100 Go SSD), région UE,
  Ubuntu 24.04, Auto Backup quotidien, sans engagement ; domaine .com chez OVH ; total ≈ 10,3 $/mois.
  Sauvegarde externe prévue sur Backblaze B2 (lot 1e). Détails au Journal.
- [x] **Lot 1b (production Docker Compose, PR #7, #8, #9)** : **en service sur le serveur le 04/12/2026** à
  `https://77-216-190-153.sslip.io` (installation parallèle : Vercel reste la production jusqu'au lot 1f). `docker-compose.yml` de production : Redis persistant (AOF), volumes de Caddy,
  `restart: unless-stopped`, journaux limités, seuls 80/443 publiés, `DOMAINE` obligatoire ; `backend/demarrer.sh`
  (migrate, collectstatic, `initialiser_plateforme`, `preparer_pilote`, gunicorn) ; Caddy met les corps de requête
  en mémoire (`request_buffers 26MB`) ; `.dockerignore`. Scripts du serveur rejouables : SSH par clé seule sans
  root (`00-mathnexus.conf`, lu avant `50-cloud-init.conf`), UFW 22 (limité)/80/443, swap 2 Go, Docker officiel
  (empreinte de la clé vérifiée). Adresse provisoire `<ip-tirets>.sslip.io` en attendant le domaine.
  22 tests de déploiement + tâche CI `deploiement` (Caddyfile validé, pile démarrée, `check --deploy` dans le conteneur).
  CI verte sur la PR #7 (22 tests sans saut, Caddyfile valide, pile démarrée, API qui répond, `check --deploy`
  sans avertissement, Redis persistant). Ce démarrage a révélé un bug préexistant, corrigé : `/app/staticfiles`
  absent de l'image, donc volume `statiques` créé au nom de root et `collectstatic` en échec.
  Sur le serveur : `verifier_serveur.sh` → « Tout est bon. » (29 vérifications : SSH par clé seule, UFW, ports en
  écoute 22/80/443 seulement, swap 2 Go, `.env` en 600, 4 conteneurs, Redis AOF, `check --deploy`, certificat
  Let's Encrypt, redirection HTTPS, en-têtes). Accès : `ssh mathnexus` (raccourci dans `~/.ssh/config` du PC, clé
  `id_ed25519_mathnexus`) ; code par clé de déploiement GitHub en lecture seule ; dépôt dans `~/mathnexus-plateforme`.
- [x] **Lot 1c (fichiers hors de la base, PR #11 fusionnée, en service sur le serveur le 04/12/2026)** : photos de copies et sujets
  joints dans un dossier privé (`devoirs/stockage.py` : `FileSystemStorage` sans URL, 600/700, noms UUID ; volume
  `fichiers` monté dans `api` seulement), servis par `FileResponse` **après** les droits (inchangés) ;
  métadonnées retirées sans dépendance (`metadonnees.py` : EXIF/XMP/IPTC/commentaires de JPEG, PNG, WebP ;
  orientation JPEG gardée ; structure abîmée refusée) ; refus 507 si moins de 1 Go libre ; fichier effacé avec
  sa ligne (cascades comprises, après validation de la transaction). **Double lecture** jusqu'au lot 1f :
  `donnees` facultatif, `FICHIERS_EN_BASE` (vrai sur Vercel) garde les envois en base ; la lecture prend le
  disque, sinon la base. `sortir_fichiers_de_la_base` (lancée par `demarrer.sh`) : métadonnées retirées, fichier
  relu et comparé (SHA-256) avant de vider `donnees`, jamais d'échec au démarrage, entrée au journal d'audit.
  238 tests serveur (SQLite et PostgreSQL 16), 33 de déploiement. PR #11 fusionnée (CI verte, dont le démarrage
  réel de la pile et les contrôles du volume), serveur mis à jour par Alseny.
  **Au lot 1f** : après la restauration, vérifier « rien à reprendre », puis supprimer la colonne `donnees` et
  `FICHIERS_EN_BASE` avec le reste du code propre à Vercel. **Au lot 1e** : sauvegarder aussi le volume `fichiers`.
- [x] **Lot 1d (déploiement automatique, PR #12 fusionnée)** : **en service depuis le 06/12/2026** (annoncé le 04/12,
  mais rien n'était installé : pas d'environnement `production`, pas de `mathnexus-deployer`). Installé pendant le
  lot 1f : `06_deploiement.sh`, environnement `production` (secrets et variables, `URL_SITE` =
  `https://app.mathnexus.net`), premier « Déploiement » lancé à la main **vert**.
  À la fusion de la PR #18, la tâche `deployer` a été sautée : `DEPLOIEMENT_ACTIF` était dans l'environnement
  `production` (le `if` d'une tâche ne voit que les variables **du dépôt**) ; variable du dépôt créée le 06/12.
  **`revenir` essayé sur le vrai serveur le 06/12/2026** : `deployer` 8ccf741 → 3d78f66, `revenir` → 8ccf741,
  `deployer` → 3d78f66, tous verts (copie de la base avant chacun, site qui répond). `revenir` sans version
  précédente refuse sans rien toucher (deux essais lancés trop tôt, rouges comme prévu).
  - `deploiement/serveur/deployer.sh`, installé par `06_deploiement.sh` dans `/usr/local/sbin/mathnexus-deployer`
    (root, 755 ; jamais mis à jour par un déploiement, `verifier_serveur.sh` signale un écart avec le dépôt) :
    commande forcée de la clé de GitHub (`restrict,command=…` sur le compte ubuntu). N'accepte que
    `deployer <sha>`, `revenir`, `etat`. Commit exigé dans `origin/main` ; refus si le dépôt du serveur a été
    retouché ; verrou ; `pg_dump` avant tout changement (`~/.mathnexus-deploiement/sauvegardes`, 600/700, 5
    gardées) ; `git checkout --detach` + `docker compose up -d --build --wait` ; `/api/auth/session/` et `/` en
    HTTPS ; échec → retour automatique au commit d'avant (code seulement, la base jamais restaurée seule) ;
    journal `~/.mathnexus-deploiement/journal.log` + `journalctl -t mathnexus-deploiement`.
  - Compose : contrôle de santé de l'API (Python, Host autorisé + `X-Forwarded-Proto`), `start_period` 180 s.
  - `tests.yml` : `permissions: contents: read`, actionlint 1.7.7 (image Docker) dans la tâche `deploiement`,
    tâche `deployer` (`needs` les 3 tâches ; push sur `main` ; `vars.DEPLOIEMENT_ACTIF == 'oui'`) qui appelle
    `deployer.yml` (aussi lançable à la main : `deployer` / `revenir`) : environnement `production` (secrets
    `SERVEUR_CLE_SSH`, `SERVEUR_KNOWN_HOSTS` ; variables `SERVEUR_HOTE`, `URL_SITE`), concurrence sans
    annulation, empreinte épinglée, vérification vue d'Internet, clé effacée du runner.
  - 86 tests de déploiement (53 nouveaux), mutations vérifiées. Reste à Alseny : `deploiement/README.md`
    section 6 (clé, GitHub, premier déploiement manuel, `DEPLOIEMENT_ACTIF=oui`, essai de `revenir` après la
    fusion suivante). **Au lot 1f** : changer `URL_SITE` et `SERVEUR_KNOWN_HOSTS` si l'adresse change.
- PR #12 : CI verte (86 tests de déploiement sans saut, dont le vrai sshd ; actionlint 1.7.7 ; API « Healthy »
  dans la pile démarrée ; tâche `deployer` sautée sur une PR, comme prévu).
- [x] **Lot 1e (sauvegarde, PR #13 fusionnée)** : **en service depuis le 06/12/2026** (annoncé le 04/12, mais pas
  installé). Compartiment B2 `mathnexus-sauvegardes` (région us-east, privé, Object Lock compliance 14 j, règles
  de cycle de vie), clé d'application limitée au compartiment, clé age sur le PC d'Alseny
  (`%USERPROFILE%\mathnexus\cle-sauvegarde.txt`, age 1.3.2 pour Windows), `07_sauvegarde.sh` → minuterie 03 h 35.
  Première sauvegarde `quotidien/2026-12-06T191226Z` ; **essai de restauration réel réussi** (145 s, toutes les
  tables égales, voir `deploiement/ESSAIS_RESTAURATION.md`).
  - `deploiement/serveur/sauvegarder.sh` → `/usr/local/sbin/mathnexus-sauvegarder` (root), lancé par
    `mathnexus-sauvegarde.timer` (03 h 30, `Persistent=true`) : `pg_dump` + `tar` du volume `fichiers` (dans le
    conteneur `api`), **chiffrés au vol** par age pour la clé publique d'Alseny (clé privée sur son PC seulement),
    manifeste (version du code, tailles, SHA-256), `rclone copy --immutable` vers `b2:<compartiment>/quotidien/<date>/`
    (+ `mensuel/` le 1er), `rclone check`. Refuse : clé privée dans `/etc/mathnexus-sauvegarde`, moins de place
    que base + fichiers + 2 Gio. État : `/var/lib/mathnexus-sauvegarde` (`derniere_reussite`, `journal.log`),
    `journalctl -u mathnexus-sauvegarde`.
  - Rotation et protection **par B2** : règles de cycle de vie (`quotidien/` 14 j, `mensuel/` 365 j), Object Lock
    **compliance** 14 j (le site de B2 ne permet sans doute pas de retirer `deleteFiles` d'une clé : la clé du
    serveur est « Read and Write » limitée au compartiment, le verrou empêche toute suppression avant 14 j).
  - `07_sauvegarde.sh <cle_age.pub>` : apt `age` et `rclone`, scripts dans `/usr/local/sbin`, réglages
    `/etc/mathnexus-sauvegarde` (700/600 : `destinataire.txt`, `sauvegarde.conf`, `rclone.conf`), minuterie.
    Rejouable, garde les réglages B2.
  - `restaurer.sh` → `mathnexus-restaurer` : `liste` / `telecharger <copie>` (sudo ; empreintes vérifiées,
    fichiers toujours chiffrés dans `~/restauration/<date>`) ; `essai <date>` / `reprise <date>` (sans sudo, clé
    privée sur l'entrée standard depuis le PC, jamais écrite). Essai : pile `mathnexus-essai` (db, redis, api ;
    jamais `web`), base vide → `pg_restore` → `tar` → API → `migrate --check` → `verifier_fichiers` → lignes par
    table comparées à la production → `down -v` (toujours). `reprise` : serveur neuf seulement (refus si la pile
    ou le volume `donnees_pg` de production existe).
  - `backend/devoirs/management/commands/verifier_fichiers.py` (lecture seule) : fichier présent et de la bonne taille
    pour chaque `Photo`/`PieceJointe` ; compte les fichiers encore en base et les orphelins.
  - `verifier_serveur.sh` : section « Sauvegarde » (scripts identiques au dépôt, 700/600, clé publique, aucune clé
    privée `AGE-SECRET-KEY-1…` dans /etc, /root, /home, /tmp, minuterie active, dernier passage sans erreur,
    réussite < 26 h).
  - CI (tâche `deploiement`) : vraie sauvegarde et vrai essai de bout en bout (faux B2 = alias rclone local).
  - Tests : 245 serveur (+7), 155 de déploiement (+69) ; mutations vérifiées (sans `pipefail`, sans contrôle de clé
    privée / de place / de `rclone check`, `umask`, autre clé acceptée, Caddy démarré en essai, garde de `reprise`,
    pas d'effacement, empreintes non revérifiées, clé écrite sur disque, sans `verifier_fichiers`). Non détectable
    par les faux : `--exit-on-error` de `pg_restore` (couvert par l'essai de la CI) ; `read -s` (pas de terminal).
  - Reste à Alseny : `deploiement/README.md` sections 7.1 à 7.5 (clé age sur le PC, compartiment B2, `07`,
    première sauvegarde, **essai de restauration réel**), puis remplir `deploiement/ESSAIS_RESTAURATION.md`.
- [x] **Lot 1f (bascule, PR #14 à #18, terminé le 06/12/2026)** — **production sur `https://app.mathnexus.net`**
  (domaine `mathnexus.net` acheté chez OVH le 05/12/2026, enregistrement A `app` → 77.216.190.153). Partie 1, les outils (PR #14) :
  - `comptes/bilan.py` + `manage.py bilan_base [--comptes]` : lignes par modèle, verdict « données réelles » (tout
    ce que l'installation ne pose pas : autre compte, inscription, étape ouverte, progression même de l'admin,
    tentative, devoir, classe ou parcours ajoutés). Lecture seule, rien que des nombres.
  - `exporter_base` / `importer_base --remplacer` : copie par `dumpdata` / `loaddata` (identifiants gardés ; types
    de contenus et permissions par leur nom ; sessions non copiées), **indépendante des versions de PostgreSQL**
    (Neon de Vercel plus récent que le PostgreSQL 16 du serveur) ; import en une seule transaction, cache vidé,
    entrée `base_remplacee_par_import` au journal d'audit.
  - `preparer_essai_v1 [--effacer]` (`contenus/demo.py` partagé avec `preparer_demo`) : comptes d'essai de
    `e2e/v1.mjs`, mots de passe au hasard ; en production seulement avec `--production-avant-bascule` sur une base
    sans données réelles ; jamais le compte `ADMIN_TELEPHONE` ; `--effacer` retire comptes, devoirs, photos
    (fichiers compris), classe et parcours de démo ; journal d'audit.
  - `e2e/v1.mjs` : mots de passe par l'environnement ; lien « Parcours prépa » (le lot 0 avait renommé la classe,
    le scénario cherchait encore « Prépa ECG1 »). **Passé de bout en bout en local**, puis `--effacer` ramène la
    base à « installation seule ».
  - `deploiement/serveur/bascule.sh` : `domaine <nom>` (DNS = IP du serveur et pas d'IPv6, `.env` changé ligne à
    ligne avec copie 600, HTTPS vérifié, sinon ancien `.env` remis), `essai-v1` (navigateur dans un conteneur
    Playwright de la version du dépôt, `--network host`, comptes effacés même en cas d'échec), `bilan` et
    `copier` (adresse de Neon lue sans écho ou par l'entrée standard, jamais en ligne de commande ; copie de
    sécurité base + fichiers, export, site arrêté, import, fichiers d'avant retirés, `sortir_fichiers_de_la_base`,
    « rien à reprendre », `verifier_fichiers`, mêmes nombres de lignes que Neon, redémarrage). Même verrou que
    `deployer.sh`. `deploiement/README.md` section 8.
  - Tests : 264 serveur (SQLite et PostgreSQL 16, +19), 184 de déploiement (+28) ; mutations vérifiées (import
    hors transaction, `trap` d'effacement retiré, échec d'import ignoré, IPv6 non contrôlée).
  - Partie 2 (PR #15, fusionnée par Alseny le 05/12 **avant** la copie) : retrait de `vercel.json` ×2,
    `vercel_build.py`, `pyproject.toml`, `SANS_SERVEUR`, cache en base, `FICHIERS_EN_BASE`, colonne `donnees`
    (migration 0004 à garde-fou), `sortir_fichiers_de_la_base`. Vercel a redéployé ce code sans migrer Neon (plus de
    `vercel_build.py`) : la colonne `donnees` de Neon et ses photos sont intactes.
  - Partie 3 (PR #16) : copie compatible avec ce `main` — `exporter_base` ajoute le contenu de l'ancienne colonne
    (SQL brut, si elle existe) en `ancien_contenu_base64`, `importer_base` le range sur le disque dans la même
    transaction (`devoirs.fichiers.ranger_ancien_contenu` : métadonnées retirées, relu et comparé, fichiers effacés
    si la transaction est annulée) ; `bascule.sh bilan` et `copier` rétablis ; **`bascule.sh tout app.<domaine>`** :
    domaine → essai-v1 → bilan (→ copier si « oui ») → sauvegarde (`sudo systemctl start`) → téléchargement de la
    copie → `verifier_serveur.sh` → commande d'essai de restauration pour le PC ; étapes réussies sautées à la
    relance (journal). 259 tests serveur (SQLite et PostgreSQL 16), 192 de déploiement ; mutations vérifiées.
  - PR #17 : adresse de Neon reconnue dans ce que Neon fait copier (`psql '…'`) ; PR #18 : `07_sauvegarde.sh`
    accepte un fichier du Bloc-notes (CRLF, marque UTF-8, espaces, dernière ligne sans retour : la lecture
    s'arrêtait sans message).
  - **Fait sur le serveur le 06/12/2026** : `domaine` (certificat Let's Encrypt), `essai-v1` **réussi sur le domaine**
    (7 étapes, comptes d'essai effacés), bilan de Neon « données réelles : oui » (1 autre compte, 1 inscription,
    2 devoirs, 1 rendu, aucune photo), `copier` **réussi** (toutes les tables égales, journal +1), sauvegarde,
    `verifier_serveur.sh` **« Tout est bon. »** (y compris les sections lot 1d et 1e), essai de restauration réussi.
  - Projets Vercel `mathnexus` et `mathnexus-api` **en pause** (06/12/2026, accord d'Alseny). Ni les projets Vercel
    ni la base Neon ne sont supprimés : à faire seulement sur demande explicite d'Alseny.
  - Copie de sécurité du serveur d'avant la copie : `~/.mathnexus-bascule/avant-copie-20261206T023820Z` (données
    d'essai seulement), à effacer quand Alseny le veut.
- [x] **Lot 1g + 1h (surveillance, photos légères, 06/12/2026)** : module `systeme` (créé ici, il recevra Celery
  au lot 6) : `GET /api/sante/` (base, cache, disque ≥ 1 Gio ; 503 sans détail ; sans cookie), Sentry par
  `sentry-sdk` **seulement si `SENTRY_DSN`** (sans PII : ni cookies, ni corps, ni paramètres d'adresse, user = id),
  `POST /api/erreurs-client/` (erreurs JavaScript, 20/h, adresse sans paramètres) + `frontend/src/surveillance.ts`
  (5 par page) ; `08_mises_a_jour.sh` (unattended-upgrades, sécurité seulement, redémarrage 04 h 30) et section
  de `verifier_serveur.sh` ; `.github/dependabot.yml` (pip, npm, actions, docker, hebdomadaire) ; `deployer.yml`
  vérifie `/api/sante/` vu d'Internet. 1h : `compresserImage` vise 300 Ko (1600 → 1280 → 1024 px, qualité
  0,82 → 0,5, original gardé s'il est léger ou illisible, EXIF retiré et orientation appliquée). 269 tests
  serveur, 39 Vitest. Gestes d'Alseny : `deploiement/README.md` section 9.
- [x] **Lot 12 (système de design, 06/12/2026)** : `frontend/src/style/theme.css` chargé après `cahier.css` et
  `index.css`, qui redéfinit leurs variables (palette de la maquette, bleu `#1c3bb0`) : tous les écrans prennent
  l'identité sans être réécrits ; le texte des étapes garde ses titres manuscrits. Inter et Space Grotesk dans
  `public/fonts` (fichiers OFL tirés de Fontsource, aucune dépendance ; CSP inchangée). Mode sombre (système ou
  choix) et taille du texte (A− à A++) : `preferences.ts` + `ReglagesAffichage` dans l'en-tête. Composants dans
  `composants/communs.tsx` : `Chargement` (squelette), `MessageErreur` (« Réessayer »), `Vide`, `BarreProgression`
  (role progressbar), `Onglets` (motif ARIA, flèches) ; en-tête « Mn MathNexus » à `NavLink`. Contrastes AA testés
  sur 14 paires en clair et en sombre (`tests/theme.test.ts`) ; sans réseau, message clair.
- [x] **Lot 13 (catalogue, 06/12/2026)** : **format 3** (`parcours.theme` obligatoire, `niveau`, `couverture`
  {symbole texte ≤ 24, couleur #rrggbb lisible en blanc ≥ 4,5:1} ; formats 1 et 2 toujours acceptés ; un paquet
  ancien n'efface pas le thème) ; `Parcours.theme/niveau/couverture_*` (migration 0002) ; `contenus/catalogue.py`
  (valeurs des 14 parcours préchargés, posées par `preparer_pilote` sur les parcours sans thème ; couverture par
  défaut) ; `GET groupes/<id>/parcours/` donne la carte et « reprendre » (dernière étape lue non validée, sinon la
  première accessible). Front : `pages/Catalogue.tsx` (matières, « Reprendre là où tu t'es arrêté », cartes par
  thème), `catalogue.ts`. 284 tests serveur, 59 Vitest. Le moteur doit recopier `paquet.py` (lot 3).
- [x] **Lot 2 (pilote, préparé le 06/12/2026)** : `importer_historique_prepa <csv> --telephone --groupe
  [--appliquer]` (à blanc par défaut ; colonnes de Supabase reconnues ; une transaction ; pas de doublon ; journal
  d'audit ; devoirs libres corrigés datés du jour de l'évaluation) ; page publique `/guide` (fiche d'une page
  élèves et parents, imprimable, `?code=` affiché seulement s'il a la forme d'un code) ; Classes : « Envoyer le
  code (WhatsApp) » (`messageCodeClasse`, lien d'inscription pré-rempli) et « Fiche à imprimer ». Gestes :
  `deploiement/README.md` section 10. Date et effectif du pilote : à fixer par Alseny (rien n'en dépend).
- [x] **Lot 10 (page chapitre et séries, 06/12/2026)** : module `ressources` (`Serie`, `Document` PDF dans le
  dossier privé du lot 1c, effacés avec leur ligne) : le prof dépose énoncé et corrigé (PDF ≤ 10 Mo, signature
  `%PDF-` vérifiée), publie le corrigé (bouton ou date, la date prévue n'est jamais montrée aux élèves), donne la
  série en devoir (`Devoir.type = serie`, `Devoir.serie`, même classe exigée), supprime ; journal d'audit.
  Droits : `serie_visible` (classe visible + parcours rattaché, sinon 404 ; gestion réservée au prof, 403).
  `GET …/evaluations-chapitre/` (meilleur résultat). Front : `pages/Chapitre.tsx` (`VueChapitre` de la maquette :
  en-tête, onglets Parcours / Séries / Évaluations, « À faire dans ce chapitre » ; `GestionSeries` sur la page
  du parcours côté prof) ; le devoir « série » donne l'énoncé à télécharger.
- [x] **Lot 11 (voir comme un élève, mode présentation, 06/12/2026)** : `?vue=eleve` sur le sommaire et la lecture
  d'une étape (`contenus.vues.vue_privilegiee`) : le prof voit les étapes ouvertes ou fermées comme ses élèves ;
  un élève qui ajoute `?vue=…` ne gagne rien ; le prof n'enregistre jamais de progression. `Tentative.essai`
  (tentatives des profs de la classe) : exclues du carnet, un nouvel essai efface les précédents. Front :
  `vueEleve.tsx` (suffixe d'adresse gardé d'étape en étape, bandeau « Rien n'est enregistré »), boutons « Voir
  comme un élève » et « Projeter en classe » sur la page du parcours (prof) ; mode présentation (`?projeter=1`) :
  plein écran, grande police, flèches / Page suivante, Échap.
- Déploiement automatique vérifié le 06/12/2026 : push de `9c09667` sur `main` → CI verte → tâche `deployer` verte.
- `shellcheck` 0.9.0 (installé dans la session) signale toujours SC2015 (info) dans `01_ssh.sh`, alors que la CI
  passe : `test_shellcheck` échoue en local pour cette seule raison.
- Conséquence voulue de la fusion : la tâche CI `contrat` du moteur échoue (copie de `paquet.py` dépassée) jusqu'à
  **M4-b** côté moteur (recopier `paquet.py`, mettre à jour le contrat, sortir les QCM au format 2, copier `src/partages/`).

## Feuille de route V1 (validée par Alseny le 27/11/2026)

La suite est découpée en **lots** dans le document Dev-app (ordre : 0 → 1 → 2 → 10 → 11, puis 5 à 9 ; le moteur,
lots 3 et 4, en parallèle). La liste ci-dessous garde l'historique des étapes.

**Aucune fonctionnalité hors de cette liste sans l'accord d'Alseny.** Les étapes 1 à 5 sont le minimum pour lancer
le parcours prépa. La migration des parcours prépa et Terminale passe avant le PDF (M5) du moteur.

1. [x] **Remettre de l'ordre** : fusionner `claude-md` puis `m4a-evaluations` (CLAUDE.md combinés). *Fait le 27/11/2026.*
2. [x] **Contenu du parcours prépa** : paquets convertis et préchargés (pont `convertir_parcours.py` ; le moteur prendra le relais).
3. [x] **Donner du travail** : le prof assigne à un élève ou une classe une étape, une série ou une évaluation, avec
   date limite ; plusieurs par jour possibles.
4. [x] **Corriger** : l'élève répond dans l'appli (réponses saisies ou photo de copie) ; le prof corrige (note,
   commentaires, correction rédigée) ; l'élève voit sa correction ; liste « à corriger » en tête du tableau de bord
   prof. Correction par Alseny, l'IA plus tard.
5. [x] **Mise en ligne sur un serveur** (Docker Compose, sortie de Vercel) : faite le 06/12/2026, `https://app.mathnexus.net`
   (lots 1a à 1f ; restent 1g surveillance et 1h photos légères).
   Ce qui est déjà noté pour cette étape :
   - comparer plusieurs fournisseurs de serveur (~4 Go) et montrer le total mensuel à Alseny avant de commander
     (budget de la V1 : environ 10 $ par mois, serveur, Bunny, domaine et sauvegardes compris) ;
   - `docker-compose.yml` a déjà `db` (PostgreSQL 16), `redis`, `api` (gunicorn) et `web` (Caddy, qui sert le front) ;
     rendre Redis persistant ; secrets dans `.env` sur le serveur, jamais dans le dépôt ;
   - déploiement par GitHub Actions après les tests ;
   - **1b fait** (04/12/2026) : compose de production, scripts du serveur, `deploiement/README.md`, serveur vérifié ;
     le serveur démarre avec une base neuve : à la bascule (1f), restaurer dans une base vidée ;
   - **1c fait** (04/12/2026) : photos et sujets sur le volume `fichiers`, reprise automatique des fichiers en base ;
   - **1d fait** (04/12/2026) : déploiement par GitHub Actions après une CI verte, clé à commande forcée, retour
     automatique ; en service, `revenir` essayé ;
   - **1e codé** (04/12/2026) : sauvegarde quotidienne chiffrée (age) de la base et des fichiers vers B2, rotation et
     verrou par B2, `mathnexus-restaurer` (essai jetable, reprise sur serveur neuf) ; reste la mise en service et
     **l'essai de restauration réel** (`deploiement/README.md`, section 7) ;
   - bascule : copie de la base de production actuelle (`pg_dump` / `pg_restore`) si elle contient des données
     réelles, vérification, changement de DNS, puis retrait de `vercel.json`, `vercel_build.py` et du mode
     `SANS_SERVEUR`, et désactivation des projets Vercel (avec l'accord explicite d'Alseny).
6. [x] **Mon espace élève** : classe privée « M1 MCS — Alseny » avec ses parcours du master (Complexité d'abord) ;
   un seul compte, bouton « Espace prof / Espace élève ».
7. [~] **Classe pilote** : parcours de Terminale préchargés, classe créée ; reste à inviter les élèves.
8. [ ] **Ensuite** : séance du jour, révision espacée, carnet d'erreurs, Bunny Stream (moteur M6), Celery, bilan
   parent, application installable hors ligne. Ce qui est déjà noté :
   - **Celery + Redis + Celery Beat** : module `systeme` (tâches, notifications, journal) ; worker et beat ajoutés au
     `docker-compose.yml` ; Redis remplace le cache en base (limitation des tentatives, cache) ;
   - **carnet d'erreurs** : chaque question ratée y entre, avec la correction et l'étape d'origine ;
   - **révision espacée** : planning des questions du carnet, recalculé chaque nuit par Celery Beat ;
   - **séance du jour** : préparée chaque nuit pour chaque élève (étapes ouvertes, évaluation quotidienne
     chronométrée, révisions dues) ;
   - **Bunny Stream** : envoi et suivi de l'encodage par Celery ; lecture adaptative par **jeton signé à durée
     limitée**, délivré par l'API après vérification des droits, avec restriction de domaine ; les vidéos ne passent
     jamais par le serveur de la plateforme ; clés Bunny dans les secrets ;
   - **bilan parent** préparé automatiquement, envoyé par Alseny.

Déjà fait et utile à la feuille de route : évaluations enregistrées sur le serveur (M4-a : tentatives, réponses,
temps par question, score, correction côté serveur).

Hors de la feuille de route (à ne pas faire sans l'accord d'Alseny) : double authentification TOTP pour admin et
prof (prévue par le skill projet-dev) ; reprise de l'historique de l'ancienne application prépa (Supabase) avant
de l'arrêter (prévue au lot 2) ; retrait de `outils/convertir_parcours.py` une fois prépa et Terminale migrés (lot 4).

Pas en Version 1 : pgvector et IA, paiement, préproduction, supervision payante.

## À reprendre plus tard

- Tableau des résultats d'évaluation pour le prof (aujourd'hui dans l'admin Django seulement), avec la fiche élève.
- Atelier Pyodide interactif : étape à part, dans une iframe isolée (sans les cookies de session), CSP adaptée.
  Animateur et mesure : quand leur code aura quitté Complexité pour le moteur.
- Liens d'un fragment vers une autre étape : mènent encore au site public (résoudre la clé d'étape).
- L'aperçu admin d'une version n'affiche pas les évaluations (message « elle se passe depuis la classe »).
- `role` d'une évaluation (entrée, sortie) : informatif ; le test d'entrée pourrait un jour permettre de sauter l'étape.
- Questions à barème (exercices rédigés, auto-correction) : format suivant, avec la migration de Terminale.

## Journal

- 26/11/2026 — Création de ce fichier (branche `claude-md`) ; état reconstitué depuis le README et le code ; tests
  relancés. Correction le même jour : Vercel avait été validé par erreur ; la cible est le serveur Docker Compose, et
  la migration passe avant Celery et Bunny. Ajout de « La suite » et du contrat de format avec le moteur.
- 27/11/2026 — M4-a : plan en QCM (toutes options recommandées : un fichier JSON par évaluation ; choix unique et
  multiple ; correction à la fin ; temps mesuré par le navigateur et plafonné par le serveur ; évaluation seule
  interactive ; composants JS de référence ici, copiés par le moteur ; tentatives illimitées sans validation
  automatique). A1 correctifs M3 → A2 format 2 → A3 modèles et import → A4 API → A5 lecteur → A6 style des blocs →
  A7 README, CLAUDE.md, PR.
- 27/11/2026 — `claude-md` fusionnée dans `main` ; `main` fusionnée dans `m4a-evaluations` en combinant les deux
  CLAUDE.md (base M4-a, plus la stack détaillée, l'hébergement actuel, les conventions et « La suite » de
  `claude-md`) ; PR #1 fusionnée. Feuille de route V1 en 8 étapes recopiée (remplace « La suite ») ; étape 1 faite.
- 27/11/2026 (soir) — Alseny demande un produit fini, utilisable tout de suite. Branche `v1-devoirs` : build Vercel
  de l'API réparé (dépendances dans `pyproject.toml`), 14 paquets préchargés, `preparer_pilote`, module `devoirs`
  (API + pages), espaces prof/élève, page Contenus clarifiée. Il reste à brancher une base PostgreSQL (Neon) au projet
  Vercel de l'API ; le serveur Docker Compose (étape 5) reste à faire.
- 28/11/2026 — Connexion en production réparée (relais `/api` du front, adresse `mathnexus-nine.vercel.app`,
  mot de passe provisoire remis au déploiement tant qu'il n'a pas été changé). Proposition « apprendre, enseigner,
  partager » rangée dans les trois versions décidées (V1 pilote, V2 tes classes, V3 l'ouverture). Puis **V1 finie**
  (branche `v1-fin`) : séance du jour, évaluations chronométrées, carnet d'erreurs, suivi, bilan parent, correction
  rapide, WhatsApp, mot de passe oublié. Prochaine étape : le serveur (étape 5), puis la V2.
- 03/12/2026 — Lot 0 (ménage), projet Claude *dev-app*. Plan en QCM : renommer sur place l'ancienne classe prépa
  (recommandé), suppression des branches par la session, livraison directe sur `main`. `preparer_pilote` : classe
  « Parcours prépa », renommage sur place + test `test_preparer_pilote_renomme_l_ancienne_classe_prepa_sur_place`
  (écrit avant le code, échouait). Scripts e2e : compte d'essai « Élève Prépa ». README et CLAUDE.md à jour ; renvois
  aux anciens documents remplacés par « Dev-app — organisation et travail restant ». Suppression des branches
  refusée depuis la session (proxy git, puis API) : à faire par Alseny. Prochaine conversation : lot 1a (choix du serveur).
- 2026-12-04 — Lot 1a : serveur Contabo Cloud VPS 4 (4 vCPU, 8 Go, 100 Go SSD), région UE, Ubuntu 24.04, Auto Backup
  quotidien, sans engagement, 8,60 $/mois (+ 2,40 $ d'installation). OVH VPS-1/2/3 en rupture en Europe et Amérique
  du Nord le 03/12/2026. Domaine .com chez OVH (≈ 1,65 $/mois). Total ≈ 10,3 $/mois. Sauvegarde externe prévue sur
  Backblaze B2 (lot 1e). Devis demandé à Stellarix (Diamniadio) pour une migration possible avant la V3 (données au
  Sénégal, CDP).
- 2026-12-04 — Lot 1b (production Docker Compose), branche `lot-1b-production`. Plan en QCM (toutes options
  recommandées) : adresse provisoire sslip.io, un seul `docker-compose.yml` réglé par `.env`, scripts du serveur
  rejouables dans le dépôt, `git clone` par clé de déploiement en lecture seule + construction sur place. Par défaut :
  SSH sur 22, pas de fail2ban, Redis en AOF `everysec`, Docker depuis le dépôt officiel. Tests écrits avant le code
  (11 puis 22, rouges d'abord) ; mutation vérifiée : sans `PasswordAuthentication no`, `sshd -T` donne `yes` et le
  test échoue. 203 tests serveur, `check --deploy` sans avertissement. La CI (démarrage réel) a trouvé le
  bug de propriétaire de `/app/staticfiles` (502), corrigé dans le Dockerfile. PR #7 verte. Reste à Alseny : dérouler
  `deploiement/README.md` sur le serveur, lancer `verifier_serveur.sh`, voir la CI verte, fusionner la PR.
- 2026-12-04 (après-midi) — PR #7 fusionnée. Alseny ne peut pas coller dans le terminal : ajout de
  `deploiement/serveur/05_env.sh` (adresse sslip.io depuis l'IP, secrets tirés au hasard, trois questions,
  fichier en 600, jamais d'écrasement) et de `test_env.py` (8 tests, écrits avant ; mutation vérifiée : sans
  guillemets simples, `$Essai` disparaît du mot de passe lu par Docker Compose). 30 tests de déploiement.
- 2026-12-04 (soir) — Lot 1b déroulé sur le serveur avec Alseny. Obstacles : collage impossible dans la console VNC de
  Contabo (→ travail depuis l'invite de commandes Windows, `05_env.sh`) ; `ssh` présentait `id_ed25519` au lieu de
  `id_ed25519_mathnexus` (→ raccourci `Host mathnexus` dans `~/.ssh/config` du PC) ; `05_env.sh` lancé avec sudo,
  `.env` à root illisible par docker compose (→ `chown`, puis refus de sudo dans le script, PR #9, test écrit avant) ;
  `03_swap.sh` sauté puis relancé. Résultat : `verifier_serveur.sh` « Tout est bon. », certificat Let's Encrypt obtenu.
  Prochaine conversation : lot 1c (fichiers hors de la base).
- 2026-12-04 (nuit) — Lot 1c (fichiers hors de la base), branche `lot-1c-fichiers`. Plan en QCM (toutes options
  recommandées) : double lecture jusqu'au 1f (disque sur le serveur, base sur Vercel), Django sert le fichier en
  flux après les droits (pas de X-Accel-Redirect), métadonnées retirées côté serveur sans dépendance, stockage
  Django privé (`FileField` + `FileSystemStorage`, prêt pour un stockage objet). Par défaut : volume monté dans
  l'API seule, noms UUID, refus 507 sous 1 Go libre, `fichiers/` hors de l'image. Étapes : 1 stockage et
  métadonnées (16 tests, rouges d'abord) → 2 disque et double lecture (11 tests) → 3 reprise (8 tests) →
  4 volume (3 tests du compose + contrôles CI et `verifier_serveur.sh`). Mutations vérifiées (commentaires JPEG
  gardés, signal d'effacement, nettoyage après échec de la base, empreinte, métadonnées à la reprise). La fausse
  photo des anciens tests (200 zéros) est maintenant refusée : remplacée par une vraie structure JPEG. Démarrage
  réel de la pile impossible dans la session (Docker Hub refusé par le proxy) : confié à la CI, verte sur la PR #11.
  Prochaine conversation : lot 1d (déploiement automatique).
- 2026-12-04 (soir) — Lot 1d (déploiement automatique), branche `lot-1d-deploiement`. Plan en QCM (toutes options
  recommandées) : commit exact testé (`git checkout --detach`, refusé hors de `main`) plutôt que `git pull` ; clé
  du compte ubuntu en `restrict,command=` (un compte dédié n'ajoutait presque rien : piloter Docker vaut root) ;
  retour automatique + `pg_dump` avant chaque déploiement, base jamais restaurée seule ; actionlint en CI. Par
  défaut : workflow réutilisable (CI + lancement manuel), environnement `production` limité à `main`, empreinte
  épinglée, activation par `DEPLOIEMENT_ACTIF`. Étapes : 1 `deployer.sh` (26 tests, rouges d'abord ; mutation
  « sans contrôle de main » d'abord ratée car le commit n'était pas connu du serveur → test corrigé) → 2 santé
  de l'API → 3 `06_deploiement.sh` (13 tests dont un vrai sshd lancé en simple utilisateur ; mutations sans
  `restrict` et sans `command=` détectées) → 4 workflows (9 tests + actionlint). Prochaine conversation : lot 1e
  (sauvegarde), après la mise en service du 1d.

- 2026-12-04 (nuit) — Lot 1e (sauvegarde), branche `lot-1e-sauvegarde`, PR #13. Alseny confirme 1d en service
  (`revenir` essayé). Plan en QCM (toutes options recommandées) : age (clé publique sur le serveur, privée sur le
  PC) + rclone ; rotation par les règles de cycle de vie de B2 + Object Lock ; base + volume `fichiers` (pas le
  `.env`, refait par `05_env.sh`) ; essai sur le serveur dans une pile jetable, clé par le tuyau SSH. Par défaut :
  minuterie systemd 03 h 30. Changement en cours de route : Object Lock en **compliance** plutôt que governance
  (une clé « Read and Write » du site de B2 garde sans doute `deleteFiles`). Étapes : 1 `sauvegarder.sh` (24 tests,
  rouges d'abord) → 2 `07_sauvegarde.sh` + unités (13) → 3a `verifier_fichiers` (7 tests Django) → 3b `restaurer.sh`
  (28 ; vert du premier coup, donc 8 mutations vérifiées) → 3c essai de bout en bout dans la CI → 4
  `verifier_serveur.sh` → 5 README section 7. Vérifié dans la session avec les vrais `age` et `rclone` (alias local) :
  envoi, `mensuel/` le 1er, refus d'écraser une copie, liste, téléchargement. `essai` sans sudo : le compte ubuntu
  est dans le groupe docker, et la clé B2 (root) ne sert qu'à `liste` et `telecharger`.

- 2026-12-04 (nuit) — Lot 1f (bascule), **carte blanche** d'Alseny : options recommandées prises sans QCM, notées ici.
  Constats : la PR #13 (1e) était encore ouverte → branche partie de `lot-1e-sauvegarde` ; la base de Vercel est
  un projet Neon géré par l'intégration Vercel (`tiny-base-…`, organisation de Vercel) : le connecteur Neon ne la
  voit pas, et l'adresse est « sensitive » → bilan fait **sur le serveur** (`bascule.sh bilan`), l'adresse ne passe
  jamais par le chat. Vercel et le serveur tournent le même commit de `main` (mêmes migrations). Décisions :
  1) copie par `dumpdata`/`loaddata` plutôt que `pg_dump`/`pg_restore` (versions de PostgreSQL différentes) ;
  2) scénario V1 joué sur le domaine **avant** la copie, comptes d'essai effacés juste après (des comptes à mot de
  passe connu ne restent jamais en production ; la copie remplace de toute façon la base) ; navigateur dans un
  conteneur Playwright sur le serveur (la session Claude n'atteint ni le serveur ni Vercel) ; 3) GitHub joint le
  serveur par son IP : `SERVEUR_KNOWN_HOSTS` et `SERVEUR_HOTE` inchangés, seule `URL_SITE` change ; 4) seul
  `app.<domaine>` est servi (l'adresse sslip.io s'arrête), sans enregistrement AAAA ; 5) deux PR : les outils
  d'abord (la colonne `donnees` sert encore à la copie), le retrait de Vercel ensuite ; 6) projets Vercel mis en
  pause, jamais supprimés ; base Neon gardée. Vérifié : la CSP de Caddy (`img-src 'self' data:`) suffit aux
  parcours préchargés (aucune image externe, seulement des vidéos GitHub Pages, permises par `media-src https:`).

- 2026-12-05 — Lot 1f, suite (carte blanche). Alseny n'avait pas encore de domaine : `mathnexus.com` pris,
  `mathnexus.net` acheté chez OVH (8 500 FCFA TTC la 1re année, 11 800/an ensuite ; OVH plutôt que Contabo : moins
  cher et domaine indépendant du serveur, utile pour une migration vers Stellarix). La PR #15 (retrait de Vercel)
  a été fusionnée avant la copie ; Vercel l'a déployée sans migrer Neon. Décision : rendre la copie compatible avec
  ce `main` (contenu de l'ancienne colonne exporté en SQL brut et rangé sur le disque à l'import) plutôt que revenir
  en arrière, et tout regrouper dans `bascule.sh tout` pour réduire les gestes d'Alseny à : DNS chez OVH, deux
  variables GitHub (`URL_SITE`, `DEPLOIEMENT_ACTIF`), l'adresse de Neon, une ligne sur le serveur, l'essai de
  restauration depuis le PC (clé privée). La session ne peut ni joindre le serveur (SSH), ni écrire les variables
  GitHub (proxy), ni toucher au DNS d'OVH (pas de connecteur).

- 2026-12-06 — Lot 1f terminé (carte blanche). Sur le serveur : domaine, scénario V1, bilan et copie de Neon (adresse
  passée par un fichier du PC envoyé dans `ssh … < neon.txt` : le collage échouait dans le terminal), puis
  installation des lots 1e et 1d, annoncés en service le 04/12 mais jamais installés (révélé par `bascule.sh tout`
  et par l'absence d'environnement `production` sur GitHub). Pas de `winget` sur Windows 10 : age 1.3.2 téléchargé
  depuis GitHub (empreinte SHA-256 vérifiée). Réponses B2 passées par un fichier (`b2.txt`) : trois défauts du
  Bloc-notes (CRLF, espaces, dernière ligne sans retour) corrigés dans `07_sauvegarde.sh` (PR #18). L'applicationKey
  B2 a été montrée une fois dans le chat : remplacement conseillé à Alseny. Résultat : `verifier_serveur.sh`
  « Tout est bon. », essai de restauration réel réussi, Vercel en pause. Prochaine conversation : lots 1g et 1h.
- 2026-12-06 (fin) — PR #18 fusionnée, CI verte sur `main`, mais tâche `deployer` sautée : `DEPLOIEMENT_ACTIF` a été
  créée dans l'environnement `production` et non dans les variables du dépôt (la doc était juste). Document Dev-app
  mis à jour (lot 1 coché jusqu'à 1f, message de départ 5).
- 2026-12-06 (soir) — Alseny a créé la variable du dépôt et lancé « Déploiement » : `deployer`, `revenir`,
  `deployer` verts sur le serveur (`revenir` du lot 1d vérifié). Lot 1 terminé jusqu'à 1f.
- 2026-12-06 (nuit) — **Programme complet, carte blanche** : lots 1g+1h → 12 → 13 → 2 → 10 → 11 → 14 → 15 → 6 → 9 →
  16 → 5 → 7, moteur 3, 4, 8 après le 13. Aucune question : option recommandée prise et notée ici. Dépendances
  autorisées : celery, redis, sentry-sdk, pyotp, openpyxl. Décisions faute de réponse (les champs du message
  étaient restés vides) : pilote sans date ni effectif (rien n'en dépend dans le code) ; Supabase **sans accès** →
  import préparé, lancé par Alseny ; TOTP **codée**, obligatoire seulement quand `TOTP_OBLIGATOIRE=1` (il faut
  d'abord l'enrôler) ; Bunny **pas de compte** → lot 7 désactivé par défaut. La session n'atteint pas
  `app.mathnexus.net` (proxy 403) : la preuve « le site répond » est la tâche `deployer` (curl vu d'Internet).
- 2026-12-06 — Lot 1g+1h. Décisions : `systeme` créé dès maintenant pour la santé ; erreurs du navigateur par une
  route maison plutôt que `@sentry/browser` (aucune dépendance front) ; moniteur externe (UptimeRobot, compte
  d'Alseny) sur `/api/sante/` plutôt qu'un script sur le serveur (un serveur arrêté ne peut pas prévenir) ;
  sécurité seulement dans unattended-upgrades, Docker exclu. Tests écrits avant (10 serveur, 4 Vitest, 5 de
  déploiement, rouges d'abord).
- 2026-12-06 — Lot 12. Décisions : surcharger les variables existantes plutôt que réécrire chaque écran (aucune
  fonctionnalité touchée) ; le cahier quadrillé reste pour le texte des étapes (la maquette ne montre pas
  l'intérieur d'une étape) ; préférences dans `localStorage` (propres à l'appareil, aucune donnée au serveur).
- 2026-12-06 — Lot 13. Décisions : couverture = tuile couleur + symbole en texte (comme la maquette ; pas d'image,
  donc rien à téléverser ni à servir, CSP inchangée) ; valeurs des parcours préchargés dans le code plutôt que de
  reconstruire leurs paquets (le moteur les apportera au lot 4) ; « reprendre » calculé à partir de
  `derniere_ouverture_le` (déjà enregistré) ; séance du jour et devoirs restent en tête de la classe jusqu'au
  tableau de bord élève (lot 14).
- 2026-12-06 — Lot 2. Le connecteur Supabase voit un projet de l'ancienne application prépa, **en pause** : non
  rouvert (geste d'Alseny), donc schéma inconnu → import par export CSV aux colonnes reconnues plutôt que par
  requête directe ; le compte de l'élève passe par l'import de liste existant (aucun code de plus). Aucun nom
  d'élève dans le dépôt.
- 2026-12-06 — Lot 10. Décisions : un modèle `Document` (un PDF) réutilisant `devoirs.fichiers.creer/reponse`
  plutôt que deux champs fichier (une seule façon d'écrire et de servir) ; série rattachée à la classe **et** au
  parcours (deux classes qui partagent un parcours n'ont pas les mêmes séries) ; corrigé avant publication : 403
  pour l'élève de la classe (il sait que la série existe), 404 hors classe ; `SommaireParcours` remplacé par la page
  chapitre.
- 2026-12-06 — Lot 11. Décisions : vue élève et présentation passées dans l'adresse (survivent au changement
  d'étape, aucun état à garder) ; les tentatives du prof restent possibles (il doit voir l'évaluation comme un
  élève) mais marquées `essai` plutôt que non enregistrées (la correction s'affiche à partir de la tentative) ;
  effacées au prochain essai, puis chaque nuit au lot 6.
