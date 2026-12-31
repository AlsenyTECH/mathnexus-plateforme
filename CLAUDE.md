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
| Backend | Django 5.2 LTS + Django REST Framework, Python 3.13, pytest ; sessions par cookie + CSRF, Argon2id |
| Base | PostgreSQL 16 en production (`DATABASE_URL`), SQLite par défaut en local |
| Front | React 19 + TypeScript + Vite (construit avec Node 24 LTS) ; React Router, `fetch`, KaTeX, DOMPurify. Volontairement simple : pas de gestionnaire d'état ni de bibliothèque de composants |
| Composants partagés avec le moteur | `frontend/src/partages/` : JavaScript **sans dépendance**, typé par JSDoc (`// @ts-check`, `allowJs` + `checkJs`) |
| Tests front | Vitest + Testing Library ; bout en bout (Chrome) : `frontend/e2e/scenario.mjs` (parcours complet), `frontend/e2e/evaluation.mjs` (évaluations), `frontend/e2e/devoirs.mjs`, `frontend/e2e/v1.mjs` (V1 complète) |
| CI | GitHub Actions (`.github/workflows/tests.yml`) : pytest sur SQLite **et** PostgreSQL 16, `manage.py check --deploy`, `tsc -b`, Vitest, build |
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
python manage.py runserver                :: http://localhost:8000 ; admin Django : /gestion/
python manage.py importer_paquet chemin\paquet.zip [--publier]
python manage.py preparer_demo            :: classe « Démo évaluations » + parcours d'essai + un élève
python manage.py paquet_exemple %TEMP%\exemple-format2.zip
python manage.py paquet_exemple --format4 %TEMP%\exemple-format4.zip   :: exercices suivis, graphique, construction
python manage.py paquet_exemple --format5 %TEMP%\exemple-format5.zip   :: atelier Python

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

Les parcours viennent du moteur (lot 4) : dans le dépôt du parcours, `moteur paquet --dossier plateforme/<slug>`,
puis `python manage.py importer_paquet <slug>.zip --publier` ; ou automatiquement, en brouillon, par la tâche
« Plateforme » du dépôt quand le secret `MATHNEXUS_CLE_DEPLOIEMENT` y est créé.

Commandes de gestion : `initialiser_plateforme` (lancée par `demarrer.sh` à chaque démarrage), `importer_paquet`,
`preparer_demo`, `paquet_exemple`, `verifier_fichiers` (lecture seule : chaque photo et sujet
retrouve son fichier ; lancée par l'essai de restauration), `bilan_base [--comptes]`, `exporter_base`,
`importer_base --remplacer` (copie d'une base, lot 1f ; resserviront pour un changement de serveur),
`reinitialiser_totp <téléphone ou identifiant>` (lot 5, téléphone perdu), `preparer_essai_v1 [--effacer]` (comptes d'essai de `e2e/v1.mjs`, utilisée par `deploiement/serveur/bascule.sh essai-v1`).

## Organisation

```
backend/
  config/          réglages (tout par variables d'environnement, voir .env.example), URL (toutes sous /api/,
                   admin Django sous /gestion/)
  comptes/         Utilisateur (téléphone normalisé +221… ou identifiant, lot 41b), appareils, journal d'audit, inscription, connexion, validation
  organisations/   Organisation, AnneeScolaire, Groupe, Inscription ; acces.py = le périmètre de chaque compte
  contenus/        Parcours, versions, parties, étapes, rattachements ; acces.py = ouverture et niveau d'accès
                   paquet.py + FORMAT_PAQUET.md = LE CONTRAT avec le moteur ; exemple.py = parcours d'essai (format 2)
  progression/     étapes ouvertes et validées par élève (clés stables)
  evaluations/     Evaluation, Question (importées), Tentative, Reponse (temps par question) ;
                   tentatives.py = les règles (échéance, temps plafonné, correction) ; vues.py = l'API
  devoirs/         Devoir, Rendu, Photo, PieceJointe ; regles.py = qui voit quoi ; stockage.py = dossier privé
                   (FICHIERS_RACINE) ; fichiers.py = écrire / servir / effacer (seul endroit qui touche au disque) ;
                   metadonnees.py = photos sans EXIF/XMP ; photos.py = types et tailles
  exercices/       exercices suivis du format 4 (Exercice, ReponseExercice, Revision) ; regles.py = ce qu'on montre avant
                   et après la réponse, révisions à 1, 3, 7, 30 jours (lot 26)
  ressources/      séries d'exercices (Serie, Document PDF) d'un parcours dans une classe (lot 10)
  ia/              aide à la correction par IA, éteinte par défaut (lot 30) ; fournisseur.py = le seul endroit qui parle
                   au fournisseur ; AccordIA = l'accord noté par l'admin ; hibou.py = les réponses aux élèves (lot 51),
                   éteintes par défaut, préparées par le worker (taches.py)
  suivi/           séance du jour, tableau de classe, fiche élève, bilan parent ; tableaux.py = tableaux de bord (lot 14)
  seances/         séance en direct, questions éclair (lot 15) ; questions des élèves (lot 50) : reperes.py = l'endroit de la
                   leçon, conversations.py = les règles, pieces.py = photos et vocaux, vues_questions.py = l'API
  systeme/         santé, suivi des erreurs (lot 1g) ; Celery : taches.py, JournalTache, Rappel (lot 6)
frontend/src/
  api/             client (cookie + CSRF ; GET, POST, PUT, PATCH, DELETE) et types
  pages/           Entree (connexion, inscription…), Eleve (lecteur), Prof, Admin
  lecteur/         Contenu.tsx (HTML nettoyé + composants), composants.ts (registre data-composant),
                   evaluation.ts (évaluations à barème des pages cahier, format 1), figures, KaTeX ;
                   format 4 : expression.ts (formules lues sans code), graphique.ts (SVG), exercice.ts, construction.ts
  partages/        evaluation.js + evaluation.css, banc.py (essais de l'atelier Python) : COPIÉS PAR LE MOTEUR (voir Conventions)
  style/           cahier.css (application), blocs.css (blocs des fragments du moteur, limités à .lbody)
docs/              DEV-APP.md (copie du document Dev-app), GESTES.md (gestes d'Alseny et leur état), securite/ (lot 5)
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
puis `ia` et `offres`) n'est pas appliqué tel quel : `organisations` joue le rôle de `scolarite` ; `systeme` existe
depuis le lot 1g (Celery au lot 6).

## Contrat avec le moteur de contenu

`backend/contenus/FORMAT_PAQUET.md` et `backend/contenus/paquet.py` (`lire_paquet`) **font autorité** sur le format
des paquets (format 5 depuis le lot 48, `FORMAT_ACTUEL` ; les formats 1 à 4 restent acceptés). Le moteur produit exactement ce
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

## État (au 31/12/2026)

Production : **https://app.mathnexus.net** (Contabo, Docker Compose), déploiement automatique après chaque fusion
(tâche `deployer`, qui vérifie aussi `/api/sante/` vu d'Internet). Le détail des lots 0 à 1f (serveur, fichiers,
déploiement, sauvegarde, bascule) est dans `deploiement/README.md` et au Journal ; ce qui suit est l'essentiel.

- **Phase 1, M4-a, V1** (novembre) : comptes par téléphone (Argon2id, statuts, validation, import de listes),
  sessions cookie + CSRF, 5 connexions/min, 2 appareils, journal d'audit ; paquets (brouillon → publication),
  ouverture progressive, accès public/inscrit/premium ; progression ; évaluations format 2 (correction côté serveur,
  temps par question) ; devoirs (texte, photos, correction, « À corriger »), séance du jour, évaluations
  chronométrées, carnet d'erreurs (1, 3, 7 jours), suivi et bilan parent, correction rapide, WhatsApp, mot de passe
  provisoire. 14 parcours préchargés (`contenus_initiaux/`) ; `preparer_pilote` crée « Parcours prépa »,
  « Terminale S2 », « Recherche MCS Alseny DIALLO ».
- **Lot 0** : ménage (les 7 branches fusionnées restent à supprimer par Alseny sur GitHub).
- **Lots 1a–1f** : Contabo Cloud VPS 4 (≈ 10,3 $/mois avec le domaine `mathnexus.net` chez OVH) ; compose de
  production (Redis AOF, Caddy, seuls 80/443) ; photos et sujets dans le volume privé `fichiers` (`devoirs/stockage.py`,
  `fichiers.py`, métadonnées retirées, 507 sous 1 Gio) ; `deployer.sh` (clé à commande forcée, `pg_dump` avant,
  retour automatique, `revenir` essayé) ; sauvegarde chiffrée age → B2 chaque nuit (Object Lock 14 j, essai de
  restauration réel réussi le 06/12) ; bascule faite le 06/12 (base Neon copiée, Vercel **en pause**, jamais supprimé
  sans accord ; copie de sécurité `~/.mathnexus-bascule/avant-copie-20261206T023820Z` à effacer quand Alseny veut).
- [x] **Lot 1g + 1h** : module `systeme` : `GET /api/sante/` (base, cache, disque ; 503 sans détail), Sentry si
  `SENTRY_DSN` (sans PII), `POST /api/erreurs-client/` + `surveillance.ts` ; `08_mises_a_jour.sh` (sécurité seulement,
  redémarrage 04 h 30) ; Dependabot ; `compresserImage` vise 300 Ko. Gestes : `deploiement/README.md` section 9.
- [x] **Lot 12** : `style/theme.css` (palette de la maquette, Inter et Space Grotesk dans `public/fonts`, CSP
  inchangée), mode sombre et taille du texte (`preferences.ts`), composants `Chargement` (squelette),
  `MessageErreur` (« Réessayer »), `Vide`, `BarreProgression`, `Onglets` ; contrastes AA testés.
- [x] **Lot 13** : **format 3** (`theme` obligatoire, `niveau`, `couverture` {symbole, couleur lisible en blanc}) ;
  `contenus/catalogue.py` (valeurs des 14 parcours préchargés) ; « Mes cours » (`pages/Catalogue.tsx`), « reprendre ».
- [x] **Lot 2** (préparé) : `importer_historique_prepa` (CSV de Supabase, à blanc par défaut), `/guide` (fiche
  élèves-parents), envoi du code de classe par WhatsApp. Gestes : `deploiement/README.md` section 10.
- [x] **Lot 10** : module `ressources` (séries PDF, corrigé publié par bouton ou date, série en devoir), page
  chapitre de la maquette (`pages/Chapitre.tsx`), `…/evaluations-chapitre/`.
- [x] **Lot 11** : `?vue=eleve` (prof seulement, `vue_privilegiee`), `Tentative.essai` (tentatives des profs, hors
  carnet, effacées au prochain essai) ; mode présentation (`?projeter=1`, flèches, Échap) ; `vueEleve.tsx`.
- [x] **Lot 14** : `suivi/tableaux.py` (rien de stocké) : `GET tableau-eleve/?groupe=` (indicateurs, travail,
  8 dernières notes sur 20 et moyenne de la classe, progression par chapitre, points faibles du carnet),
  `GET groupes/<id>/tableau-prof/` (copies à corriger, moyenne, rendus à temps, résultats par devoir, questions les
  plus ratées, élèves à suivre : retards, moyenne en baisse, inactivité 7 j, carnet ≥ 10), `GET aujourdhui/` (vue
  « Aujourd'hui » du prof, toutes classes ; questions des élèves depuis le lot 15). Front : `pages/Tableaux.tsx` (courbe
  SVG + tableau caché pour les lecteurs d'écran), navigation de classe « Mes cours / Tableau de bord / Carnet ».
- [x] **Lot 15** : module `seances` : séance en direct (une active par classe, mode suivre/libre, présences vues
  dans les 20 s), questions éclair (bonne réponse cachée aux élèves jusqu'à « Montrer la correction », histogramme
  pour le prof, réponse refusée une fois close), « Je ne comprends pas » (`QuestionEleve`, 10/h, élèves seulement,
  dans « Aujourd'hui » et le décompte de la séance, « Vu » par le prof). Front : `pages/Direct.tsx` (`useSondage`
  2,5 s, en pause si l'onglet est caché ; pages séance prof et élève ; bandeau « En direct » dans la classe ;
  bouton « Je ne comprends pas » sous chaque étape ; « Lancer une séance en direct » sur la page du parcours).
- [x] **Lot 6** : Celery (`config/celery.py`, broker Redis base 1, tâches tout de suite sans Redis en local et en
  test), conteneurs `worker` (2 processus) et `beat` (un seul) dans le compose, contrôlés par `verifier_serveur.sh` ;
  `systeme/taches.py` (journalisées dans `JournalTache`) : `preparer_nuit` 02 h 10 (carnets d'erreurs), `menage`
  02 h 40 (essais des profs > 1 j, rappels anciens, présences des séances finies), `creer_rappels` 06 h 30 (devoir
  à rendre dans les 24 h, révisions du jour ; un par objet et par jour) ; `Rappel` + `mes-rappels/` ; rappels sur
  le tableau de bord élève ; « Rappeler sur WhatsApp » dans le suivi d'un devoir.
- [x] **Lot 9** : barème des devoirs rédigés (`Devoir.bareme`, `Rendu.points_bareme`, note = somme), aperçu admin
  d'une version avec ses évaluations (bonnes réponses), liens d'un fragment vers une autre étape résolus dans la
  classe (`lecteur/liens.ts`), PWA (`manifest.webmanifest`, `public/sw.js` écrit à la main, icônes 192/512),
  notifications des rappels quand l'application est ouverte (`pwa.ts`).
- [x] **Lot 16** : banque d'exercices par notion (`ressources/banque.py`, `Exercice` partagé dans l'organisation,
  modifiable par l'auteur, « Donner en devoir »), export des notes CSV et Excel (`suivi/outils.py`, openpyxl,
  formules neutralisées, journal d'audit), duplication d'une classe (`admin/groupes/<id>/dupliquer/` :
  parcours et profs, sans élèves ni séries), objectif de la semaine (`suivi.Objectif`) et félicitations (objectif
  atteint, meilleure note, 3 jours d'affilée) sur le tableau de bord élève.
- [x] **Lot 5** : double authentification TOTP (`comptes/totp.py`, `vues_totp.py`, `DoubleAuthentification` ;
  connexion en deux temps, anti-rejeu, 8 codes de secours hachés, middleware qui ferme `/gestion/login/` sans code,
  `TOTP_OBLIGATOIRE=1` pour l'admin et les profs, `reinitialiser_totp`) ; page « Sécurité » (`pages/Securite.tsx`) ;
  `docs/securite/` : modèle de menaces (STRIDE), revue ASVS niveau 2, compte rendu publiable.
- [x] **Lot 7** (désactivé tant que Bunny n'est pas réglé) : `contenus/bunny.py` (urllib + hashlib), `Video`,
  envoi direct du navigateur à Bunny par TUS écrit à la main (`frontend/src/tus.ts`, signature calculée par le
  serveur), encodage suivi par Celery (`contenus/taches.py`, toutes les 15 min en rattrapage), lecture par jeton
  signé 4 h (`data-composant="video"`), page admin « Vidéos », CSP `frame-src` Bunny. Gestes : section 12.
- [x] **Lot 4** (moteur, 07/12) : les 13 parcours préchargés migrés au format du moteur dans `plateforme/<slug>/` de
  leurs dépôts (parcours-algebre-lineaire ×3, mathnexus-terminale ×4, fondements-maths-mcs ×5, reseaux-securite ×1),
  mêmes clés, texte d'origine, vérifiés paquet contre paquet ; tâche « Plateforme » dans chaque dépôt (envoi en
  brouillon si le secret existe). `outils/convertir_parcours.py` retiré. Moteur v0.5.0 (importer, envoyer) et
  v0.6.0 (lot 8 : `moteur pdf`).
- [x] **Lot 18** (refonte, 10/12) : coquille `composants/Coquille.tsx` (barre latérale collante sur ordinateur, tiroir +
  onglets en bas sur téléphone, sélecteur d'espace Administration / Espace prof / Mes études), `navigation.ts` (espace et
  liens, testés), fonds sans quadrillé (`composants/Decor.tsx`, `style/coquille.css`), illustrations SVG par chapitre
  (`illustrations/index.tsx`, choix par slug, mots-clés puis matière) à la place des formules sur les tuiles ; accueil élève
  (bandeau, reprendre, objectif en anneau, cartes matières), « Mes cours » et chapitre en bandeaux illustrés, lecteur sans
  quadrillé ; nouveau logo (`public/logo.svg`).
- [x] **Lot 19** : `organisations.Enseignement` (prof + classe + matière) et `InvitationProf` (code `PROF-…` haché,
  7 jours, une fois) ; `matieres_enseignees`/`enseigne_matiere` (organisations/acces.py) ; `est_prof_ou_admin(u, g, parcours)`
  exige la matière du parcours (progression, ouverture, séries, séances, essais, vue privilégiée) ; migration qui affecte les
  profs existants aux matières de leur classe ; `organisations/vues_profs.py` (admin : profs, affectations, invitations) ;
  inscription avec un code de prof ; page admin « Profs » (`pages/Profs.tsx`) ; `enseigne` et `mes_matieres` dans l'API.
- [x] **Lot 20** : bibliothèque (`ressources.Ressource` : série, fiche, ressource, sujet d'examen ; par matière et
  chapitre ; brouillon/publié ; corrigé publié par bouton ou date ; masquable par classe) ; `ressources/bibliotheque.py`
  (droits : matière enseignée, auteur, classe) ; page prof « Bibliothèque » (`pages/Bibliotheque.tsx`, glisser-déposer) ;
  onglets « Séries » et « Ressources » du chapitre ; « Examens et concours » dans « Mes cours ».
- [x] **Lot 21** : publication en quatre étapes (`VersionParcours.relecture_le`, `admin/contenus/versions/<id>/relecture/`,
  `changements` depuis la version publiée, `publication.ts`) : page « Parcours » (frise par parcours, « Relire », import
  manuel sous « Avancé ») et relecture (ce qui change, contrôles, « Publier » après les cases) ; accueil admin
  (`admin/tableau/`, comptes en attente, serveur et tâches de nuit) ; accueil prof (« Aujourd'hui », classes avec matières) ;
  page classe du prof en onglets (vue d'ensemble, élèves, devoirs, chapitres de sa matière).
- [x] **Lot 22** (finitions) : formules `$…$` et `$$…$$` mises en forme dans les textes des profs (consignes, banque,
  questions éclair : `rendreFormules(…, { dollars: true })`, `lecteur/TexteMath.tsx`) ; 404 de l'API en français sans nom de
  table (`config/exceptions.py`) ; arbre de la bibliothèque non collant sur téléphone ; vérification visuelle (ordinateur,
  téléphone, sombre) de tous les écrans refaits. **Refonte (lots 17 à 22) terminée.**
- [x] **Revue Dependabot** (10/12) : actions v7 (#21, #22, #23), psycopg ≥ 3.3.9 (#26), redis ≥ 8.2.0 (#27) et 6 mineures
  front (#28, dont DOMPurify 3.5.1) fusionnées ; **Django 5.2 LTS** + DRF 3.18.3 et **Node 24 LTS** (PR #51, remplace #25
  et #24) ; Python reste en 3.13 (#20 fermée), `@types/node` en 24 (#29 fermée) ; Dependabot ne propose plus les nouvelles
  versions de Python, de Node ni les majeures de `@types/node` (changées à la main, partout à la fois).
- [x] **Lot 23** (10/12, demandé par Alseny) : logo d'Alseny redessiné en SVG (`composants/Logo.tsx`, `logo-traces.ts`,
  `public/logo.svg`, `favicon.svg`, icônes 192/512, service worker v2) ; connexion et inscription dans `composants/Nexus.tsx`
  (scène « MathNexus » + formulaire ; bandeau sur téléphone) avec la **constellation** : les mathématiques au centre,
  reliées à 8 sciences qui s'allument tour à tour avec une formule (SVG + CSS `style/nexus.css`, géométrie dans
  `constellation.ts`, « Réduire les animations » respecté, dessin `aria-hidden`).
- [x] **Lot 24** (10/12, après le premier essai d'Alseny) : sessions selon le rôle (`comptes/sessions.py` : admin et
  profs 30 min sans activité / 12 h au plus, élèves 7 j / 30 j ; réglages `SESSION_*`), message « Ta session a expiré »
  (401 `session_expiree` → événement → page de connexion), « Déconnecter mes autres appareils » (`moi/deconnecter-autres/`,
  page Sécurité ouverte à tous) ; lien d'invitation ouvert en étant connecté → « Tu es déjà connecté » ; 8 niveaux de
  classe (`niveaux.ts`, migration `0003`) ; recherche, filtres et groupes par matière des parcours (`rechercheParcours.ts`,
  page Parcours et « Rattacher ») ; macros KaTeX de la physique (`\U`, `\ms`, `\mss`, `\dd`) et test qui passe toutes les
  formules des parcours préchargés dans KaTeX (`formules-parcours.test.ts`) ; leçon gardée dans sa colonne (formules larges
  qui défilent) ; titre du parcours dans la relecture.
- [x] **Lot 25** (11/12, demandé par Alseny) : page **Administration › Élèves** (`pages/Eleves.tsx`,
  `organisations/vues_eleves.py`, admin seul) : recherche, filtres classe / statut / mot de passe oublié ; modifier prénom,
  nom, téléphone (déconnecte l'élève), mineur + téléphone du parent ; ajouter à une classe, retirer d'une classe ;
  suspendre, archiver / sortir des archives ; supprimer définitivement (prénom et nom retapés ; compte et travail, fichiers
  compris) ; mot de passe provisoire avec message WhatsApp pour l'élève et le parent. « Mot de passe oublié ? »
  (`auth/mot-de-passe-oublie/`, `DemandeMotDePasse`, migration `comptes 0004`, 5/h, même réponse pour tout numéro) :
  la demande apparaît sur l'accueil admin et dans Élèves, close quand l'admin donne le mot de passe provisoire.
  « Pas connecté » porte le code `non_connecte` (`config/exceptions.py`) : le client renvoie vers la connexion
  (corrige la page Profs restée affichée avec « Informations d'authentification non fournies »). Menu Affichage fermé
  par un clic ailleurs, Échap ou un changement de page.
- [x] **Lot 26** (16/12, plan du 16/12) : **format 4**. `paquet.py` : exercices, graphiques et constructions en données,
  savoir-faire, `rattrapage_de`, cycles `college` et `elementaire`, expressions lues par un analyseur (jamais de code).
  Module `exercices` : répondre avant de voir (choix avec retour par erreur, nombre, rédaction + auto-évaluation au barème,
  construction), indices un par un, révisions à 1, 3, 7, 30 jours, essai du prof sans trace. Front : `graphique.ts`
  (SVG, curseurs, zones, asymptotes, tangente), `exercice.ts`. **Le moteur doit recopier `paquet.py`** (sa tâche
  `contrat` est rouge d'ici là) et apprendre à écrire ces fichiers.
- [x] **Lot 27** (16/12) : `exercices/maitrise.py` (rien de stocké : état d'un savoir-faire d'après les 5 dernières
  réponses, exercices et questions d'évaluation), `maitrise/`, `maitrise-classe/` (prof de la matière), `couverture/`
  (admin : ce que contient une version, savoir-faire sans exercice) ; la séance du jour devient le premier écran de la
  classe (`pages/Maitrise.tsx` : réviser, avancer, rendre), « Ce que je sais faire » sur le chapitre, exercices à
  refaire dans le carnet, trait qui relie les étapes.
- [x] **Lot 28** (16/12) : une étape `rattrapage_de` n'apparaît à l'élève qu'après une dernière tentative sous le seuil
  (ou s'il l'a commencée) : sommaire, précédente/suivante, séance du jour (« Rattraper » passe en premier) ; le prof les
  voit toutes. `diagnostic/` : après un test d'entrée (`role: entree`), savoir-faire ratés et étapes qui les travaillent.
  Carnet d'erreurs : rappels à 1, 3, 7 puis **30 jours**, maîtrise à la cinquième bonne réponse.
- [x] **Lot 29** (16/12) : atelier de géométrie écrit maison (`lecteur/construction.ts`) : modèle `Atelier` (point,
  segment, droite, compas, milieu, équerre, parallèle, rapporteur ; longueur, rayon et angle saisis ; accroche aux
  points et au demi-carreau ; annuler, recommencer) séparé de la vue SVG ; `verifier` compare la figure aux `attendus`
  et dit ce qui manque ; branché sur l'exercice de type `construction`.
- [x] **Lot 30** (16/12) : module `ia`, **éteint par défaut** : proposition de correction d'une copie rendue (devoir à
  barème) par l'API d'un fournisseur (`ia/fournisseur.py`, urllib, sans dépendance). Trois garde-fous testés : réglages
  `IA_ACTIVE`, `IA_CLE`, `IA_MODELE` ; accord noté par l'admin (`AccordIA`) ; l'IA n'écrit jamais dans la copie.
  Plafond par prof et par jour (`IA_PAR_JOUR`), journal d'audit, aucune donnée d'identité envoyée.
- [x] **Essai du format 4 en ligne** (16/12) : `contenus_initiaux/demo-format-4.zip` (identique à
  `paquet_exemple --format4`, vérifié par test) est importé et publié au démarrage, et rattaché **une seule fois** à la
  classe « Recherche MCS Alseny DIALLO ». Moteur v0.7.0 : contrat recopié, exercices, graphiques et savoir-faire dans le paquet.
- [x] **Lots 31 à 34** (21/12, **refonte visuelle** demandée par Alseny ; maquette « MathNexus — refonte visuelle,
  3 directions » dans le projet Claude, direction retenue : B « Papier et ciel » le jour, A « Nuit du Sahel » le soir).
  **31** : jetons de `style/theme.css` (jour : fond blanc cassé, encre, sarcelle `#0f5e63` ; soir : bleu nuit, ambre
  `#f2b54a` ; `--ciel-*` pour les bandeaux), barre latérale claire le jour et bleu nuit le soir (variables `--lateral-*`
  de `coquille.css`), polices **Atkinson Hyperlegible Next** (texte) et **Fraunces** (titres) dans `public/fonts`
  (Inter et Space Grotesk retirées), service worker v3. **32** : trois seuils (760, 1100, 1500 px) : tiroir et onglets
  jusqu'à 760 px, **colonne d'icônes** de 761 à 1100 px, contenu élargi au-delà de 1500 px, tableaux qui défilent dans
  leur cadre sur téléphone. **33** : quatre **scènes animées** dans `illustrations/index.tsx` (`gravitation`,
  `oscillations`, `division`, `radioactivite`, classes `sc-*`), `LIENS` + `LigneLien` (le lien maths-sciences de chaque
  dessin, sur le bandeau du chapitre), « Le lien du jour » sur l'accueil élève (`lienDuJour.ts`, change à chaque visite).
  **34** : le **hibou** (`composants/Hibou.tsx`, `hibou.ts`, `public/hibou/` : clip réel de 5 s sans son, WebM 53 Ko,
  MP4 65 Ko, image fixe 26 Ko) sur la connexion et l'accueil élève. Tout le nouveau style est dans `style/refonte.css`.
- [x] **Lot 35** (21/12, après l'essai d'Alseny ; PR #72 puis relecture prof et admin, fusionnées le 21/12 à sa demande) : **le hibou
  en grand**. `HibouFond` (fond de son parent : connexion, bandeau d'accueil élève, félicitations, page introuvable),
  `HibouCoin` (rond animé en bas à droite au-delà de 1100 px, monté par la coquille ; ouvre les raccourcis de l'espace,
  pas de chat), `Vide hibou` (photo, écrans vides de l'élève) ; `hibou.ts` : `choisirClip` (grand clip 1280 × 720,
  108 Ko en WebM, au-delà de 760 px hors 3G ; petit 640 × 360, 47 Ko, sinon), `coinPermis`. `CadreNexus scene="hibou"`
  pour la connexion et « Mot de passe oublié ? » : **le hibou est le fond de toute la page et le formulaire une carte au
  centre** (`.nexus-plein`) ; l'inscription garde la constellation. Ciel étoilé qui dérive sur tous
  les bandeaux (`ciel-derive`, calque déplacé par `transform`). Style : fin de `style/refonte.css` (« lot 35 »),
  couleur `--hibou-ciel`. Service worker v4. **Relecture prof et admin** (16 pages, 4 tailles, jour et soir, mesurée par script) :
  texte des étapes de publication par `--etape-texte-0…3` (illisible le soir avant), bouton WhatsApp en `var(--prof)`,
  `.pile > *{min-width:0}` (l'onglet « Élèves » élargissait la page de 135 px sur téléphone), champs limités à leur cadre.
  **Retour en arrière** : composant `Retour` (`communs.tsx`), vrai bouton de 44 px, dans le lecteur (ramène au chapitre ;
  flèche seule dans la barre du haut sur téléphone), la page d'un devoir et le carnet ; trois raccourcis dans le sommaire du
  lecteur (`side-raccourcis` : les liens du menu, accueil, cours, carnet) ; le premier lien de chaque fil d'Ariane (`.fil`,
  9 pages) est un bouton de 44 px, en CSS seulement. Non relu : la correction d'une copie
  (aucune copie rendue dans la base d'essai).
- [x] **Lot 36** (21/12, choix d'Alseny : de vraies vidéos par matière) : `fonds.ts` (`FONDS_VIDEO`, `fondVideo(matiere)` :
  une ligne par clip, reconnu par des morceaux du nom de la matière), `composants/FondMatiere.tsx` (la vidéo si la matière
  en a une, sinon le dessin), `ClipAdapte` (deux tailles, partagé avec le hibou), `public/fonds/<nom>{,-petit}.{webm,mp4,jpg}`,
  service worker v5. Bandeaux concernés : « Mes cours » d'une matière, chapitre, classe du prof. **Fait : Sciences
  physiques** (satellite en orbite, boucle aller-retour de 10 s, 280 Ko en WebM, 116 Ko sur téléphone) ; **le 29/12** (vidIQ,
  MiniMax H3 768p, 90 crédits) : **Mathématiques** (figures dorées : triangle, parabole, cercle et tangente), **Informatique**
  (puce et circuits), **Réseaux et sécurité** (réseau de nœuds et cadenas), chacun avec son `-anime.webp` (lot 45).
  Recette rejouable : rogner 1344 × 768 en 16:9, 5 s aller puis retour, VP9 et H.264 en deux passes (220/290 kbit/s, 88/95
  sur téléphone), WebP animé 640 × 360 réglé pour rester sous ~550 Ko.
- [x] **Lot 37** (21/12, demandé par Alseny) : relecture d'une version avec « Voir les corrigés » / « Voir comme un élève »
  (`lecteur/apercuEleve.ts`) : en mode élève, les tests se passent avec le composant partagé, corrigés dans le navigateur à
  partir de la route d'aperçu (admin seulement) ; aucune tentative, rien d'enregistré. Les exercices du format 4 restent en
  aperçu complet.
- [x] **Lot 38** (21/12, choix d'Alseny en QCM) : suivi d'un parcours dans une classe (`suivi/parcours.py`, route `suivi/`,
  `pages/SuiviParcours.tsx`, à la place de l'ancien tableau de progression sur la page du parcours côté prof) : grille élèves ×
  étapes (validée, en cours, rattrapage, pas commencée ; notes des tests sur 20), moyennes des tests (sortie et évaluations,
  pas l'entrée) et des devoirs du parcours, maîtrise des savoir-faire, petite courbe par élève (agrandie au toucher), classe
  semaine par semaine (moyenne et étapes validées par élève), « En ce moment » (24 h) ; relue toutes les 15 s (`useSondage`).
- [x] **Lot 39** (21/12, demandé par Alseny) : **« Mon profil »** (`pages/Profil.tsx`, route `/compte/profil`, lien dans la
  barre latérale et sur la carte du compte) : compte en lecture seule (« pour changer autre chose, demande à
  l'administration »), changement du mot de passe par la route de la V1 `moi/mot-de-passe/` (ancien mot de passe vérifié,
  8 caractères au moins, autres appareils déconnectés, journal), désormais limitée à 10 essais par heure
  (`LIMITE_CHANGER_MOT_DE_PASSE`) ; **galerie de thèmes** (`themes.ts` : 12 thèmes, dont Noir, et 11 sombres tirés de
  palettes libres MIT : Catppuccin, Tokyo Night, Rosé Pine, Dracula, Nord, Everforest, Gruvbox, Kanagawa, Solarized,
  One Dark ; plus Aube, clair et doux) : `jetonsDe` en tire toutes les variables CSS, `preferences.ts` les pose sur la
  page avec `data-theme` (base) et `data-palette` ; vignettes `composants/Themes.tsx` dans le profil et le menu Affichage ;
  contrastes AA de chaque thème testés. Le panneau du hibou du coin se ferme au clic ailleurs.
- [x] **Lot 40** (23/12, audit d'expérience puis maquette validée par Alseny : « facile pour n'importe qui, surtout au téléphone ») :
  **accueil unique** `/classe/:g/tableau` (`accueil.ts` choisit UNE chose à faire, « Ensuite », matières), statistiques dans
  « Mes progrès » (`/classe/:g/progres`) ; menu de l'élève : Accueil, Cours, Réviser, Moi (ni « Plus » ni « Affichage » ; les
  comptes à plusieurs espaces gardent le menu complet) ; « Moi » (`pages/Profil.tsx`) : mot de passe, affichage (Auto, Clair,
  Sombre, les 14 autres thèmes à la demande, taille, hibou), appareils ; `ChampMotDePasse` (« Afficher », règles cochées en
  direct) ; page publique `/conditions` ; devoir en trois gestes ; page chapitre sans onglets ; connexion : logo et nom avant le
  hibou ; **humeurs du hibou** (`hibou.ts` : attentif, jubile, encourage, dort ; réglage pour l'arrêter) à la place du hibou du
  coin ; zéro sans barre (`outils/zero_sans_barre.py`) ; vocabulaire élève : « leçon », « terminée ». Serveur : toutes les erreurs
  d'inscription d'un coup, fractions acceptées (`5/2`), `valider/` répond **409** tant que l'évaluation de la leçon n'a pas été
  passée. Style : `style/simple.css`.
- [x] **Lots 42 et 43** (23/12) : lecteur de leçons. Le lot 42 montrait un écran par idée ; essayé puis **retiré le jour même**
  (« appuyer sur Suivant à chaque fois devient fastidieux »). Lot 43 : la leçon **défile en entier**, trait de lecture sous
  l'en-tête, un seul bouton à la fin (« J'ai terminé, leçon suivante ») qui enregistre et enchaîne ; `FinDeLecon` (hibou)
  seulement en fin de partie ou de chapitre (`apresLaLecon`), ou s'il manque un test (409) ; `?test=<clé>` descend au test.
  Tablette et ordinateur : pages de l'élève centrées, chapitres côte à côte, cibles d'au moins 44 px au doigt.
- [x] **Lot 44** (23/12, demandé par Alseny) : **retrouver un parcours**. `rechercheParcours.ts` : `classeDe` (réunit « 6e »,
  « 6ème », « Sixième » ; sans niveau → « À classer »), ordre des études, filtres classe / matière / état, `compter` (le nombre
  de chaque bouton), `grouperParClasse`, filtres dans l'adresse (`?classe=3e&etat=a_relire`), `retourParcours`. Page Parcours :
  la liste d'abord, les quatre étapes de publication repliées dessous ; mêmes filtres dans « Rattacher un parcours ».
  **Alseny est seul admin, sans autre prof** : « Espace prof » s'appelle « Mes classes », « Profs » n'est plus au menu (la page
  `/admin/profs`, ses routes et le modèle du lot 19 restent, pour plus tard).
- [x] **Lot 41a** (23/12) : **connexion plus sûre**. `comptes/adresse.py` : la vraie adresse de la personne (dernière valeur de
  `X-Forwarded-For`, `NUM_PROXIES` = 1 en production, 0 en local), pour le journal et toutes les limites. `comptes/limites.py`
  (`Essai` : `verifier`, `echec`, `reussite` ; `liberer`) : 5 essais/min par compte, 60/min par adresse, pause de 15 min après 10
  échecs, pour l'API **et** `/gestion/login/` (`ConnexionGestion`, `comptes/admin.py`) ; compteurs atomiques dans Redis ; réglages
  `CONNEXION_*` (`LIMITE_CONNEXION` n'est plus lu). `comptes/provisoire.py` : mot de passe provisoire valable 7 jours
  (`mot_de_passe_provisoire_le`, migration `0005`, **toujours** par `donner_mot_de_passe_provisoire` ou avec sa date), middleware
  qui ferme tout sauf une courte liste (403 `mot_de_passe_a_changer`) ; `Protege` renvoie vers `/mot-de-passe`. CI :
  `deploiement/tests/essai_pile_connexion.py` sur la vraie pile.
- [x] **Lot 45** (24/12, demandé par Alseny) : **le hibou bouge sans qu'on le touche**. `demarrerClip` (`hibou.ts`) lance la vidéo
  dès l'affichage ; si le téléphone refuse (`NotAllowedError`, iPhone en mode économie d'énergie), une image animée
  `<nom>-anime.webp` (640 × 360 au plus) la remplace : connexion, bandeaux, humeurs, fonds de matière, exercices. Un nouveau clip
  a donc aussi besoin de son `-anime.webp`. « Réduire les animations » et le réglage du hibou gardent l'image fixe.
- [x] **Reconnexion** (25/12, demandé par Alseny) : `identifiant.ts` et `CompteDuNavigateur` (`ChampMotDePasse.tsx`) donnent au
  navigateur le compte qui change de mot de passe ; tout nouveau formulaire de mot de passe doit le contenir. Textes : le
  provisoire ne marchera plus.
- [x] **Lot 41b** (25/12) : **identifiant de connexion**. `Utilisateur.identifiant` (unique) et `telephone` facultatifs, NULL quand ils
  manquent, **jamais `""`** ; contrainte `telephone_ou_identifiant` (migration `0006`, aucune ligne modifiée). `comptes/identifiant.py` :
  `nouvel_identifiant(prenom)` et `lire_saisie(saisie)`, le **seul** endroit qui lit ce qu'on tape pour entrer (API, `/gestion/`,
  limites, `get_by_natural_key`). `nom_de_connexion` : le numéro, sinon l'identifiant. Front : un champ « Téléphone ou identifiant » ;
  `identifiant.ts` et `CompteDuNavigateur` prennent le **compte** (`compte=`), plus un numéro.
- [x] **Lot 46** (29/12, demandé par Alseny) : **supprimer un parcours, le détacher d'une classe**. Page Parcours › « Supprimer »
  (`pages/GestionParcours.tsx`, `GET/DELETE admin/contenus/parcours/<slug>/`, `contenus/suppression.py`) : le serveur dit ce qui serait
  perdu et exige le titre retapé dès qu'il y a quelque chose à perdre. Classes › Gérer › « Parcours de cette classe » › « Détacher » (la
  route existait, sans écran) : le travail est gardé. `contenus.Retrait` (migration `0006`) retient ce que l'admin a retiré :
  `initialiser_plateforme`, l'envoi du moteur (409) et `preparer_pilote` ne le ramènent pas ; importer à la main ou rattacher l'efface.
- [x] **Lot 47** (30/12, demandé par Alseny) : **suivi de tous les élèves**. `suivi/eleves.py` (`suivi-eleves/`, `suivi-eleves/<id>/`),
  `pages/SuiviEleves.tsx` sous `/prof/suivi` **et** `/admin/suivi` (menu « Suivi »), résumé sur les deux accueils. Une carte par élève, ceux
  qui décrochent en premier (activité, travail de la période, moyenne, tendance, avancement) ; journal jour par jour (leçons, tests,
  exercices, devoirs, notes, « Je ne comprends pas ») avec la courbe des notes ; filtres classe, parcours, période dans l'adresse. Rien
  de stocké. Le temps passé sur une leçon n'est pas mesuré ; une leçon rouverte plusieurs fois ne montre que sa dernière ouverture.
- [x] **Lot 41c** (30/12) : **routes admin des comptes
  sans téléphone**, sans écran. Double authentification **pas exigée pendant la phase de test** (choix d'Alseny) ; `TOTP_OBLIGATOIRE=1` la
  rend obligatoire partout, `/gestion/` compris : à allumer **avant l'ouverture au public**. `organisations/creation_eleves.py` : `POST admin/eleves/`, 1 à 60 élèves, tout ou rien, homonymes en 409.
  `accord_parent_le` et `accord_parent_par` (migration `0007`), toujours par `noter_accord_parent` / `retirer_accord_parent`.
  `PATCH telephone: null` retire un numéro perdu (identifiant tiré, appareils déconnectés). `avec_nouvel_identifiant` : la **seule** façon
  d'enregistrer un identifiant neuf. `comptes/validateurs.py` : mot de passe égal au numéro ou à l'identifiant refusé.
  Tests : `connecter_avec_code` (`conftest.py`) pour un compte à double authentification.
- [x] **Lot 48** (30/12, demandé par Alseny) : **les ateliers Python tournent dans la leçon**. **Format 5** : réponse `programme` d'un
  exercice (code de départ, clavier simulé, essais sur l'affichage ou sur une fonction, structures exigées ou interdites). `lecteur/python.ts`
  ouvre un **cadre isolé** (`public/python/cadre.html`, `sandbox="allow-scripts"`, aucun réseau) où Pyodide 0.26.4 (`public/python/`, Python
  3.12, 6 Mo compressés, lus au premier « Exécuter ») tourne dans un fil arrêté après 10 s ; `lecteur/programme.ts` = l'éditeur ; `partages/banc.py`
  = les essais, même fichier dans les tests serveur. Le serveur n'exécute jamais le code : il garde le programme et le verdict du navigateur.
- [x] **Lot 49** (30/12, demandé par Alseny) : **« Mes études » enregistre**. `contenus.acces.travail_enregistre` : dans une classe où le compte est
  élève validé, ses leçons, exercices et tests sont gardés, **même s'il est admin**. `contenus.vues.garde_trace(request, groupe, parcours)` est le
  **seul** endroit à appeler avant d'enregistrer (elle ajoute : rien en « vue élève », `?vue=eleve`, envoyé aussi par les exercices et les
  tests). `est_prof_ou_admin` ne décide plus que de ce qu'on peut **lire ou gérer**. `groupes_comme_eleve` est dans `organisations/acces.py`.
- [x] **Lot 50** (30/12, demandé par Alseny) : **la question se pose dans la leçon, sur la partie travaillée**. Un repère = un `h2`/`h3`, un `.exo`
  ou un exercice suivi, numérotés dans l'ordre de la page par `seances/reperes.py` **et** `lecteur/reperes.ts` (mêmes éléments, même ordre :
  changer l'un, c'est changer l'autre) ; le navigateur n'envoie que le numéro. `QuestionEleve` garde le titre et le passage ; `MessageQuestion`,
  `PieceQuestion` (photos, vocal d'une minute). `pour_prof` / `attend_prof` : à qui d'agir. `pages/Questions.tsx` : panneau dans la leçon, « Mes
  questions » (depuis l'accueil), `/prof/questions`. Rappel à l'élève par `systeme/rappels.py`. Vocaux effacés la nuit (`menage`). Le worker monte
  maintenant le volume `fichiers`. Essai : `e2e/questions.mjs`.
- [x] **Lot 51** (30/12, demandé par Alseny) : **le hibou répond en premier**, réglé sur le serveur (`HIBOU_ACTIF`, `IA_CLE`, `HIBOU_MODELE`).
  `ia/hibou.py` : `contexte` (leçon, partie, exercice, correction, réponse de l'élève), `CONSIGNES` (un indice, puis la méthode, jamais la
  solution), `raison_du_refus` (accord `AccordHibou`, test ou devoir chronométré en cours, plafonds). `[[PROF]]` conseille le prof, `[[ALERTE]]`
  lui envoie la question. Le prof relit tout (« Avec le hibou ») et signale une réponse fausse. **Allumé le 31/12** avec Sonnet 5.6, premier essai d'Alseny réussi (30 questions à poser avant les élèves) : geste 25,
  par `deploiement/serveur/10_hibou.sh` (clé, modèle, essai ; `eteindre`).
- [x] **Lot 52** (31/12, demandé par Alseny) : **bilan parent détaillé**. `suivi/bilan.py` (`rediger`) écrit le message : travaux, notes, puis un
  bloc par parcours de la classe travaillé pendant la période (leçons terminées et en cours, tests sur 20, exercices, savoir-faire acquis et à
  retravailler, leçon suivante) ; une ligne pour un parcours en pause, une seule pour ceux pas commencés. Un prof ne détaille que ses matières.
- [ ] **Lot 41** (plan validé le 23/12, **41a à 41c faits, reste 41d et 41e**) : comptes d'élèves sans téléphone, créés et réinitialisés par **l'admin seul**.
  Champ `identifiant` à part (`awa-k7m4` : prénom + 4 caractères au hasard), téléphone facultatif, contrainte en base « au moins
  l'un des deux » ; un seul champ « Téléphone ou identifiant » ; mineur : téléphone du parent **et** accord coché (date, auteur) ;
  double authentification exigée pour créer ces comptes ou redonner un mot de passe : reportée à la fin de la phase de test (30/12). Étapes : **41a** connexion (5 essais/min
  par compte et 60/min par adresse, pause de 15 min après 10 échecs ; mot de passe provisoire valable 7 jours et changement imposé
  par le **serveur** ; vraie adresse IP au journal) → **41b** modèle et migration → **41c** routes admin → **41d** écrans, fiches à
  imprimer, `/conditions` → **41e** modèle de menaces et revue ASVS. Reste constaté : l'import de listes ne demande pas le parent, l'élève passe pour majeur.
- `shellcheck` 0.9.0 local signale SC2015 (info) dans `01_ssh.sh` ; la CI passe.

## Feuille de route V1 (validée par Alseny le 27/11/2026)

La suite est découpée en **lots** dans le document Dev-app ; programme complet du 06/12/2026 : 1g+1h → 12 → 13 → 2 →
10 → 11 → 14 → 15 → 6 → 9 → 16 → 5 → 7 (moteur : 3, 4, 8). **Aucune fonctionnalité hors de cette liste sans
l'accord d'Alseny.** Étapes historiques : 1 ordre [x] ; 2 contenu prépa [x] ; 3 donner du travail [x] ; 4 corriger
[x] ; 5 serveur [x] (lots 1a–1h) ; 6 espace élève d'Alseny [x] ; 7 classe pilote [~] (inviter les élèves) ;
8 ensuite (séance du jour, carnet, Celery, Bunny, bilan parent, PWA) → lots 6, 7, 9.

**Plan du 16/12/2026** (analyse d'expert, document « Analyse d'expert — pédagogie, plateforme, sécurité » du projet ;
validé en QCM, carte blanche, lots à la suite) : 26 format 4 (exercices suivis, graphiques) → 27 séance du jour en
premier écran, chemin du chapitre, maîtrise par savoir-faire → 28 seuil, rattrapage, test d'entrée → 29 atelier de
géométrie (6e à 3e, écrit maison) → aide à la correction par IA, **préparée mais éteinte**. Gestes d'Alseny :
`docs/GESTES.md` (double authentification, pilote, contenus).

Pas en Version 1 : pgvector, paiement, préproduction, supervision payante.

## À reprendre plus tard

- `GET admin/eleves/?groupe=` et `POST admin/eleves/<id>/classes/` avec un identifiant de classe mal formé : erreur 500 au lieu de 400
  (constaté au lot 41c, admin seul, aucun écran ne l'envoie). Remède : `pk_field=UUIDField()`, comme dans `creation_eleves.py`.
- **`frontend/e2e/v1.mjs` ne passe plus** (constaté le 21/12 sur une plateforme locale) : il date d'avant les lots 21 et
  27. « Donner du travail » est maintenant dans l'onglet « Devoirs » de la classe, et la séance du jour a changé d'écran
  (`.seance` n'existe plus). À remettre à jour avant de le relancer sur le domaine.
- `e2e/scenario.mjs`, `evaluation.mjs` et `devoirs.mjs` datent d'avant les lots 40 et 42 (libellés, une seule page d'accueil, écrans de
  leçon) : à mettre à jour avant de les relancer, avec `v1.mjs`.
- Styles sans usage depuis le lot 40 dans `coquille.css`, `refonte.css`, `theme.css` (`.reprendre-carte`, `.jour-…`, `.topbar`…) : à nettoyer.
- Texte de `/conditions` : à relire par Alseny ; à compléter avant l'ouverture au public (CDP).
- Tableau des résultats d'évaluation pour le prof : fait par le lot 38 (grille), reste les questions les plus ratées par test.
- Atelier Python (lot 48) : ni `numpy` ni vitrine publique (sans compte, l'atelier ne s'affiche pas). Animateur et mesure : quand leur code aura quitté Complexité pour le moteur.
- `role` d'une évaluation (entrée, sortie) : informatif ; le test d'entrée pourrait un jour permettre de sauter l'étape.
- Questions à barème dans le paquet (auto-correction) : format suivant, avec la migration de Terminale ; le barème
  des devoirs rédigés existe depuis le lot 9, côté plateforme seulement.

## Journal

Entrées du 26/11 au 05/12 condensées le 06/12/2026 (le détail est dans l'historique git de ce fichier) :

- 26–27/11 — Création du fichier ; Vercel validé par erreur, cible = serveur Docker Compose. M4-a (format 2,
  évaluations en données, composants partagés copiés par le moteur, correction à la fin, temps plafonné par le
  serveur). Feuille de route V1 en 8 étapes.
- 27–28/11 — V1 utilisable puis finie (devoirs, séance du jour, évaluations chronométrées, carnet, suivi, bilan
  parent, correction rapide, WhatsApp, mot de passe provisoire).
- 03/12 — Lot 0 : classe « Parcours prépa » renommée sur place ; renvois vers le document Dev-app ; suppression des
  branches refusée depuis la session (à faire par Alseny).
- 04/12 — Lot 1a : Contabo Cloud VPS 4 (OVH en rupture), B2 pour la sauvegarde, devis Stellarix pour plus tard.
  Lot 1b : compose de production, scripts du serveur rejouables, `05_env.sh` (Alseny ne peut pas coller dans la
  console), raccourci `ssh mathnexus`. Lot 1c : fichiers sur le volume privé, double lecture jusqu'au 1f, métadonnées
  retirées sans dépendance. Lot 1d : commit exact (`--detach`), clé `restrict,command=`, retour automatique, actionlint.
  Lot 1e : age + rclone, Object Lock **compliance**, essai de restauration dans une pile jetable.
- 04–05/12 — Lot 1f (carte blanche) : copie par `dumpdata`/`loaddata` (versions de PostgreSQL différentes),
  scénario V1 sur le domaine avant la copie, adresse de Neon jamais dans le chat, `mathnexus.net` chez OVH, copie
  rendue compatible avec le `main` sans colonne `donnees`, `bascule.sh tout`.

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
- 2026-12-06 — Lot 14. Décisions : statistiques calculées à la demande (aucune table ; quelques dizaines d'élèves) ;
  notes ramenées sur 20 à partir des devoirs notés ; « élèves à suivre » par quatre règles simples et lisibles ;
  « Mes cours » reste l'accueil de la classe, avec un rappel « Aujourd'hui : N choses à faire » vers le tableau de
  bord (séance du jour et devoirs y passent). État du CLAUDE.md condensé (le détail des lots 1a–1f reste au Journal
  et dans `deploiement/README.md`).
- 2026-12-06 — Lot 15. Décisions : interrogation (2,5 s, 15 s pour le bandeau) plutôt que WebSocket (aucun
  changement de Caddy, de gunicorn ni du proxy ; reprise toute seule après une coupure 3G) ; choix des questions
  éclair en texte simple (pas de HTML à nettoyer) ; une seule question ouverte à la fois ; présence = vu dans les
  20 dernières secondes ; « Je ne comprends pas » réservé aux élèves (le prof reçoit, il n'envoie pas).
- 2026-12-06 — Lot 6. Décisions : tâches simples (fonctions décorées) plutôt qu'un moteur de règles ; la séance du
  jour reste calculée à la demande (rapide), seule la synchronisation des carnets passe la nuit ; l'import des
  paquets reste synchrone (≤ 25 Mo, quelques secondes, l'admin attend la réponse et ses problèmes) ; rappels dans
  l'application (pas de SMS, payant) et lien WhatsApp prêt pour le prof ; worker sans le volume des fichiers.
- 2026-12-06 — Lot 9. Décisions : barème porté par le **devoir** (plateforme) plutôt qu'un format 4 de paquet (le
  moteur n'a rien à changer ; le prof l'écrit « intitulé ; points ») ; service worker écrit à la main, réseau d'abord
  pour les pages, cache d'abord pour `/assets/` (noms à empreinte), **jamais** `/api/` ni `/gestion/` (données
  personnelles) ; notifications des rappels seulement quand l'application est ouverte (le « web push » demande
  une dépendance et des clés VAPID : V3) ; liens internes : l'ancre doit être une clé d'étape du parcours.
- 2026-12-06 — Lot 16. Décisions : banque partagée entre les profs d'une **organisation** (lecture) et modifiable
  par l'auteur seul ; « donner en devoir » réutilise la route des devoirs (le module `ressources` n'écrit pas dans
  `devoirs`) ; export en notes **sur 20** (devoirs et évaluations comparables), CSV au point-virgule avec BOM
  (Excel en français), cellules commençant par = + - @ préfixées d'une apostrophe ; duplication sans élèves, sans
  séries (fichiers propres à une classe) ni étapes déjà ouvertes, inscriptions fermées ; objectif en étapes
  validées (seule mesure déjà enregistrée), fixé par l'élève, félicitations calculées sans table.
- 2026-12-07 — Lot 5. Décisions : TOTP par pyotp (dépendance autorisée) sans QR code (il faudrait une
  bibliothèque) : lien `otpauth://` qui ouvre l'application sur le téléphone + clé à saisir ; connexion en deux
  temps (le compte n'est connecté qu'après le code, attente 5 min dans la session, 5 essais) ; codes de secours
  hachés à usage unique ; récupération par `reinitialiser_totp` sur le serveur (l'accès SSH prouve l'identité) ;
  middleware qui déconnecte toute session sans code (ferme le contournement par `/gestion/login/`) ; obligatoire
  seulement avec `TOTP_OBLIGATOIRE=1`. Écarts ASVS acceptés et notés : mots de passe ≥ 8 (élèves mineurs au
  téléphone), secret TOTP en clair dans la base (chiffrée en sauvegarde), dépendances sans `--require-hashes`.
- 2026-12-07 — Lot 7. Décisions : la vidéo ne passe jamais par le serveur (TUS du navigateur vers Bunny, signature
  à 6 h calculée par le serveur, clé API jamais envoyée) ; lecteur iframe de Bunny avec jeton d'intégration (pas de
  lecteur HLS à écrire ni de dépendance) ; vidéo rattachée à un parcours, lecture pour qui voit le parcours ;
  emplacement `data-composant="video"` sans changement de format ; suivi par tâche relancée chaque minute (2 h) +
  rattrapage toutes les 15 min ; désactivé tant que les trois réglages `BUNNY_*` manquent.
- 2026-12-07 — Lot 4 (fin). Décisions : migration faite depuis les paquets préchargés (mêmes clés garanties) et
  rangée dans `plateforme/` des dépôts de parcours, à côté des sites actuels ; prépa limites/suites et physique de
  Terminale migrées aussi (mêmes dépôts) ; workflows des dépôts épinglés sur le commit de la v0.5.0 en attendant
  l'étiquette ; `outils/` retiré de la plateforme (CI et documentation mises à jour). Programme carte blanche terminé.
- 2026-12-08 — Correctif : `verifier_serveur.sh` montrait worker et beat en redémarrage en boucle depuis le lot 6
  (`ModuleNotFoundError: packaging` : kombu 5.7 l'importe pour Redis sans le déclarer ; les tests ne le voyaient pas,
  pytest l'installant). `packaging` ajouté à `requirements.txt` ; la CI démarre la pile et exige worker et beat en
  marche **et** une tâche exécutée par le worker via Redis (`JournalTache`) ; `deployer.sh` vérifie aussi worker et
  beat 20 s après la mise en service (sinon retour automatique). Leçon : « --wait » ne voit pas un conteneur sans
  contrôle de santé qui plante après son démarrage.
- 2026-12-10 — Lot 17 (maquette, projet Claude) puis **refonte en code, carte blanche** (lots 18 à 22). Décisions validées en
  QCM le 09/12 : barre latérale + onglets en bas sur téléphone ; « Mes études » séparé ; documents PDF par chapitre, visibles
  pour toutes les classes (masquables) ; maquette d'abord. Remarques d'Alseny sur la maquette : barre latérale fixe, plus de
  quadrillé, des images à la place des formules, formules en vraie écriture mathématique, profs affectés à **une matière dans
  une classe**, un seul admin. Lot 18 : illustrations en **SVG dessinés dans le code** plutôt qu'images générées par un
  service (rien à télécharger en 3G, nettes à toute taille, CSP inchangée, thème sombre possible) ; le texte des étapes garde
  KaTeX (déjà juste) ; menu du téléphone ouvert « sur » une adresse (se referme en changeant de page).
- 2026-12-10 — Lot 19. Décisions : affectation dans un modèle à part (`Enseignement`) plutôt qu'une colonne de
  l'inscription (un prof peut enseigner deux matières dans la même classe) ; droit **fermé par défaut** (un prof sans
  affectation n'a aucun droit de prof sur un parcours) avec migration des profs existants ; le prof reste un lecteur des
  parcours des autres matières de sa classe (le contenu n'est pas secret) et voit tous les élèves de la classe ; code
  d'invitation stocké par son empreinte SHA-256, montré une seule fois, verrouillé à l'usage (`select_for_update`), compte
  actif tout de suite (l'admin l'a voulu en créant le code) ; un compte de prof ne peut pas être déclaré mineur.
- 2026-12-10 — Lot 20. Décisions : un nouveau modèle `Ressource` plutôt qu'élargir `Serie` (la série du lot 10 est propre
  à une classe, la ressource est partagée par toutes les classes du chapitre ; les deux s'affichent ensemble) ; la ressource
  appartient à une **organisation** (prête pour plusieurs écoles) ; un sujet d'examen n'a pas de chapitre (niveau matière) ;
  les collègues de la même matière voient les documents mais seul l'auteur (ou l'admin) les modifie ; masquage par classe
  réservé aux profs qui y enseignent la matière ; mêmes PDF que le lot 10 (contrôle `%PDF-`, 10 Mo, dossier privé).
- 2026-12-10 — Lot 21. Décisions : la relecture est une **date** sur la version (`relecture_le`) plutôt qu'un nouveau
  statut (la contrainte « une seule version publiée » et `publier()` ne changent pas) ; ouvrir l'aperçu d'un brouillon
  commence la relecture ; « Publier » attend deux cases cochées par l'admin (relu, évaluations faites) — contrôle humain,
  le serveur garde ses propres contrôles à l'import ; la rédaction reste hors plateforme (projet Claude + dépôt GitHub).
- 2026-12-10 — Lot 22. Décisions : `$…$` seulement dans les textes écrits sur la plateforme (un « $ » des fragments du moteur
  reste un dollar) ; message 404 unique et neutre (on ne révèle ni l'existence ni la table) ; captures d'écran faites avec
  une plateforme locale (SQLite, comptes d'essai) et Playwright, pas d'outil ajouté au dépôt. Gestes d'Alseny après la
  refonte : créer les comptes ou codes des profs (Administration › Profs), déposer les premiers PDF (Bibliothèque).
- 2026-12-10 — Revue des PR Dependabot #20 à #29 (QCM). Les PR dataient d'avant la refonte : chacune mise à jour avec
  `main` et repassée en CI avant fusion ; conflits de lignes voisines (requirements, workflow) résolus à la main sur les
  branches de Dependabot. Décisions : Django 5.2 LTS (5.1 sans correctifs de sécurité depuis décembre 2025 ; DRF 3.18.3
  l'exige) ; Node 24 LTS (25 est impaire et en fin de vie) ; Python 3.13 gardé (CI, image et PC alignés) ; les montées de
  Python et de Node se font à la main, partout à la fois. Deux défauts de tests trouvés : `test_bascule` figeait la
  version de Playwright (lue maintenant dans `package-lock.json`) ; `test_un_code_ne_sert_qu_une_fois` échouait quand
  30 s tournaient pendant le test (code relu dans la base ; l'anti-rejeu n'était pas en cause). Une CI de `main` a aussi
  échoué une fois sur `apt-get` (paquets `age`, `rclone` introuvables : miroir), sans lien avec le code.
- 2026-12-10 — Lot 23 (hors feuille de route, demandé par Alseny avec son logo). Décisions en QCM : logo **redessiné en
  SVG** plutôt que l'image (léger en 3G, net, fond qui suit le thème) ; fond animé en **SVG + CSS** plutôt qu'un canvas
  (rien ne tourne sur le processeur du téléphone entre deux images) ; 8 sciences (physique, chimie, biologie, médecine,
  économie, informatique, cryptographie, astronomie). Une seule animation orchestrée (une impulsion toutes les 3 s,
  boucle de 24 s) ; sur téléphone, seule la science allumée montre son nom et sa formule (lisibles) ; formules en
  Unicode (pas de KaTeX sur la page de connexion) ; tracés du logo dans un fichier `.ts` dont les SVG publics sont une
  copie vérifiée par test ; nom de fichier `logo-traces.ts` (pas `logo.ts` : Windows confondrait avec `Logo.tsx`).
  Captures vérifiées : ordinateur, téléphone, sombre, animations réduites. Aucune route, aucune dépendance.
- 2026-12-10 (soir) — Lot 24, après le premier essai d'Alseny en production (QCM, options recommandées). Trouvé : aucune
  durée de session réglée, donc le défaut de Django (14 jours pour tous, sans condition d'inactivité) ; un lien
  d'invitation ouvert sur un téléphone connecté renvoyait sans rien dire vers l'espace admin. Décisions : durées selon le
  rôle plutôt que 30 min pour tous (un élève sur son téléphone ne retape pas son mot de passe à chaque séance) ; l'heure
  de la connexion et de la dernière activité vivent dans la session (aucune table), réécrites au plus une fois par
  minute ; le cookie suit l'inactivité permise ; session fermée → 401 `session_expiree` pour l'API, `expiree` une fois dans
  `auth/session/` ; niveaux de classe propres à la classe (le `cycle` des paquets ne change pas : rien pour le moteur) ;
  recherche sans accents, mot par mot, dans le navigateur (quelques dizaines de parcours, aucune route). Cause des
  `\U{s}` en rouge : les sites des parcours avaient leurs macros MathJax (`physique/build.py` de mathnexus-terminale),
  jamais reprises pour KaTeX ; le nouveau test les aurait vues. Cause du sommaire qui recouvrait le texte : `.lesson`
  (marges automatiques) prenait la largeur de sa plus longue formule dans la grille.
- 2026-12-11 — Lot 25 (QCM). Constat : le serveur savait suspendre, réactiver et réinitialiser un mot de passe, mais
  aucun écran ne le proposait (sauf un bouton dans la fiche de suivi). Décisions d'Alseny : archiver **et** supprimer
  définitivement ; demande en ligne pour un mot de passe oublié ; **admin seul** sur les comptes élèves (pas les profs) ;
  tout modifiable (nom, téléphone, mineur et parent, classes). Choix techniques : routes sous `admin/eleves/` dans
  `organisations` (comme `vues_profs`) ; « élève » = ni admin ni prof ; journal d'audit avec les noms des champs changés,
  jamais les valeurs ; confirmation de suppression insensible aux majuscules et aux espaces ; les fichiers des photos
  s'effacent après la validation en base (signal existant, `on_commit`) ; la demande en ligne ne donne jamais de mot
  de passe toute seule (l'admin vérifie qui demande, ASVS 2.5). Cause de l'erreur de la page Profs : session fermée pour
  inactivité par la requête du jeton CSRF (`/api/auth/…`, sans 401), puis 403 « non authentifié » non reconnu par le
  client ; corrigé côté serveur (code `non_connecte`) et client (événement `session-expiree`).
- 2026-12-09 — À la demande d'Alseny (« tout sur GitHub, secrets protégés ») : copie du document Dev-app
  (`docs/DEV-APP.md`, la référence reste le projet Claude) et liste des gestes avec leur état (`docs/GESTES.md`) ;
  `.gitignore` étendu aux fichiers de réponses passés au serveur (`neon*.txt*`, `b2*.txt*`, `sentry*.txt*`, clés) ;
  `deploiement/tests/test_secrets.py` : aucun fichier de secrets suivi, aucune clé privée, DSN Sentry, clé B2 ni
  jeton GitHub dans le dépôt, `.gitignore` qui protège ces fichiers. Historique vérifié : aucun `.env` ni fichier de
  réponses n'a jamais été commité. Sentry, UptimeRobot, mises à jour et clé B2 faits par Alseny ; TOTP reporté.
- 16/12 — Lecteur : bloc « séquence pas à pas » (`data-composant="sequence"`, `src/lecteur/sequence.ts`, tests). Le
  paquet apporte toutes les étapes déjà dessinées (SVG + légende) ; le lecteur n'en montre qu'une et ajoute
  « Précédent » / « Étape suivante » (styles `.lbody .seq…` dans `blocs.css`). Aucun script dans les paquets.
  Premier usage : les quatre séquences de Réseau & Sécurité (dessinées par `outils/sequences.mjs` de ce dépôt).
- 2026-12-16 — Analyse d'expert (pédagogie, technique, sécurité) à la demande d'Alseny, puis plan validé en QCM :
  graphiques écrits maison, IA préparée éteinte, lots 26 à 29 à la suite en carte blanche, gestes notés.
  **Lot 26**. Décisions : un seul format 4 pour tout le plan (exercices, graphiques, constructions, savoir-faire,
  rattrapage) plutôt qu'un format par lot (le moteur ne recopie qu'une fois) ; graphique décrit par des expressions et
  lu par un analyseur écrit deux fois (Python pour valider, TypeScript pour dessiner) — ni `eval` ni `new Function`,
  donc un paquet ne peut toujours rien exécuter ; SVG plutôt que canvas (net, thème sombre par variables CSS) ;
  l'exercice est une donnée gardée par le serveur, comme l'évaluation : rien de la correction avant une réponse ;
  mauvais choix avec son explication écrite à l'avance (c'est là que l'IA sert, à l'atelier) ; rédaction auto-évaluée
  au barème (passe à l'échelle sans prof) ; construction vérifiée dans le navigateur (entraînement, rien de secret) ;
  les révisions ne naissent que d'un échec ; le prof essaie sans trace. Reste de `settings.py` du lot 24 nettoyé
  (`SESSION_COOKIE_AGE` défini deux fois).
- 2026-12-16 — Lot 27. Décisions : maîtrise calculée à la demande sur les 5 dernières réponses (acquis : 3 réponses au
  moins et 80 % ; à retravailler : moins de 50 %) plutôt qu'un score stocké (rien à migrer si la règle change) ; l'état
  est écrit en toutes lettres, la couleur ne fait que l'appuyer ; la séance du jour est une suite de trois temps
  numérotés avec un seul bouton, qui mène au premier temps où il y a du travail ; `evaluations/savoirs.py` donne ses
  réponses au module `exercices` (pas de lecture directe de ses tables) ; classes CSS `jour-…` (les noms `seance-…`
  et `vide` existaient déjà et se mélangeaient).
- 2026-12-16 — Lot 28. Décisions : le rattrapage est **prescrit par la dernière tentative** (une réussite l'efface)
  plutôt que verrouiller la suite du parcours (un élève bloqué décroche ; le prof garde la main avec l'ouverture
  progressive) ; un rattrapage non prescrit n'est pas listé mais reste lisible par son adresse (rien de secret) ;
  l'avancement ne compte pas les rattrapages non prescrits ; le diagnostic lit la dernière tentative du test d'entrée
  et renvoie aux étapes accessibles qui déclarent le savoir-faire ; le test de niveau public (sans compte) reste à
  faire avant l'ouverture au public.
- 2026-12-16 — Lot 29. Décisions : on **touche** des points (pas de glisser : plus sûr au doigt) ; les outils donnent des
  constructions exactes (milieu, perpendiculaire) plutôt que de simuler l'imprécision du compas — l'atelier apprend
  l'ordre des gestes, la copie papier (photo en devoir) apprend la main ; même échelle sur les deux axes ; tolérance
  du paquet pour les longueurs, 3° pour les angles ; ce qui est donné ne compte jamais comme tracé ; pas d'intersection
  de deux tracés comme point d'accroche (à ajouter quand un chapitre en aura besoin).
- 2026-12-16 — Lot 30 (IA préparée, éteinte : choix d'Alseny). Décisions : l'IA n'entre dans l'application qu'à un seul
  endroit, là où elle fait gagner le plus de temps au prof (lire une copie et proposer des points au barème) ; elle ne
  remplit pas le formulaire à sa place (il recopie ce qu'il garde) ; appel synchrone de 25 s au plus (le prof attend
  devant la copie ; pas de tâche Celery à suivre) ; réponse exigée en JSON, points plafonnés au barème et arrondis au
  quart, réponse inexploitable → 502 sans rien inventer ; ne partent que la consigne, le barème, le texte et les photos ;
  le nom écrit à la main sur une copie part avec la photo : à dire dans l'accord des parents ; retirer l'accord efface
  les propositions gardées ; le bloc du prof est invisible tant que le serveur n'est pas réglé ; `IA_MODELE` sans valeur
  par défaut (un nom de modèle se périme). Pour les élèves, l'IA reste à l'atelier : explications des erreurs et indices
  écrits à l'avance dans les exercices du format 4. CI : Docker Hub a refusé les images pendant la soirée
  (« authentication required », 429) ; tâches relancées.
- 2026-12-16 (nuit) — Alseny : « fais tout ce que tu peux, je teste dans l'application ». Fait : parcours d'essai du
  format 4 préchargé et rattaché à sa classe privée par `initialiser_plateforme` (aucune commande à taper ; détaché, il
  ne revient pas) ; moteur au format 4 (PR mathnexus-moteur#6) ; `docs/DEV-APP.md` resynchronisé. Non fait, parce que
  cela demande Alseny : double authentification (son téléphone), étiquette `v0.7.0` du moteur, comptes Bunny et IA.
  À savoir : connecté en admin, il essaie les exercices **sans trace** (ni maîtrise ni révisions) ; pour les voir, il
  faut un compte élève dans une classe.
- 2026-12-21 — **Refonte visuelle, lots 31 à 34** (hors feuille de route, demandée par Alseny ; maquette d'abord, puis
  « code directement, je veux un produit fini », carte blanche). Choix d'Alseny en QCM : maquette d'abord ; les quatre
  tailles d'écran posent problème ; fonds en vidéo ; hibou réel. Décisions prises et pourquoi : **un seul clip réel**
  du hibou (généré une fois, 5 s) plutôt que la 3D en temps réel, incompatible avec « un hibou réel » et trop lourde
  pour un Android d'entrée de gamme (pas de three.js, aucune dépendance) ; clip recadré en 4:3 et encodé à 640 × 480
  sans son : il pèse si peu (53 Ko) qu'il passe en 3G, l'image fixe reste seule avec « Réduire les animations »,
  l'économie de données ou la 2G ; **scènes en SVG + CSS** plutôt qu'une vidéo par chapitre (une vidéo par chapitre
  coûterait des crédits et des Mo à chaque nouveau cours ; un dessin se choisit par mots-clés, comme au lot 18) ; le
  « nexus » est une donnée du front (`LIENS`), pas du paquet : rien à changer dans le moteur ; jetons surchargés
  plutôt qu'écrans réécrits (même méthode qu'au lot 12) ; **une seule police de titre** (Fraunces) pour le jour et le
  soir, alors que la maquette A en montrait une autre (deux fichiers de moins en 3G) ; la couleur de chaque matière ne
  change pas (bandeaux des chapitres) ; polices copiées depuis les paquets `@fontsource` (licence OFL jointe), sans les
  ajouter à `package.json`. Le compte du lien du jour vit dans `localStorage` (rien au serveur). Vérifié : `tsc -b`,
  223 tests Vitest (15 nouveaux, `tests/refonte.test.tsx`), construction, captures avec une plateforme locale
  (connexion, accueil, « Mes cours », chapitre ; téléphone, tablette, portable, grand écran ; jour et soir ; le clip
  joue). **Reste à faire** : le hibou dans les écrans vides, les félicitations et les erreurs ; d'autres scènes
  (optique, chimie, électricité) quand les chapitres existeront ; d'autres clips du hibou (bravo, réflexion) ; relire
  les 20 pages une à une sur une vraie tablette ; resynchroniser `docs/DEV-APP.md` et le document Dev-app du projet.
- 2026-12-21 (lot 35) — Remarques d'Alseny après essai : « je n'ai pas vu ce qu'il y avait dans la maquette » et « le
  hibou, je le vois en petit : l'idée, c'est de l'avoir en grand, qu'il soit même le fond de certaines pages », avec un
  petit hibou animé en bas à droite sur ordinateur, à la place habituelle d'une aide. Constat, maquette et code côte à
  côte : la maquette validée montrait le hibou posé en grand sur la scène de connexion et un ciel animé sur la moitié
  de l'écran ; le lot 34 l'avait mis dans une fenêtre de 150 px, et les scènes du lot 33 ne se déclenchent sur aucun
  chapitre actuel. **Leçon : un écart avec une maquette validée se demande avant de coder, il ne se note pas après.**
  Décisions : le clip d'origine (720p, 16:9, déjà payé) est réencodé en grand, **aucun crédit dépensé** ; son ciel de
  nuit sert de fond, donc pas de détourage ni de vidéo transparente (absente de Safari) ; dans un bandeau, le clip est
  décalé de 26 % vers la droite et son bord se fond dans le bleu mesuré sur l'image (`--hibou-ciel`) : texte à
  gauche, hibou à droite ; sur téléphone, le hibou passe au-dessus du texte ; la connexion prend le hibou et
  l'inscription garde la constellation du lot 23 (rien de ce qu'Alseny avait demandé n'est retiré) ; le hibou du coin
  ouvre les liens du menu, sans chat ni requête (l'IA reste éteinte, V3) et disparaît en mode présentation ; les écrans
  vides montrent la photo et non le clip (plusieurs par page) ; fonds en dessins animés, les vraies vidéos par matière
  attendent l'accord d'Alseny (crédits). Supposé faute de réponse au QCM : hibou côté élève pour les écrans vides,
  clip actuel pour les félicitations, captures par la session. Vérifié : `tsc -b`, 233 tests Vitest (10 nouveaux,
  `tests/lot35.test.tsx`, écrits avant), construction, captures sur une plateforme locale (connexion, inscription,
  accueil, carnet, page introuvable, chapitre, accueil admin ; téléphone, tablette, portable, grand écran ; jour et
  soir ; les deux clips jouent, aucune erreur dans la console). Sécurité : aucune route, aucune donnée, aucune
  dépendance ; fichiers servis par le même domaine (CSP inchangée). `docs/DEV-APP.md` et le document du projet
  resynchronisés (lots 31 à 35). **Non fait** : relecture des pages prof et admin aux 4 tailles.
- 2026-12-21 (lot 35, suite) — Alseny, après les captures : « sur la page de connexion, le formulaire doit être au
  centre et le hibou en fond de toute la page », puis « tu peux passer directement au code, tout fusionner ».
  Décisions : le hibou est au milieu du clip, donc une carte centrée le cacherait : le calque du clip fait 120 % de la
  page et déborde à gauche (le hibou se retrouve à 22 % de la largeur, 16 % sur un petit portable), son bord droit se
  fond dans le bleu ; l'en-tête et la devise sont posés par-dessus pour que la carte soit vraiment au milieu (marges
  mesurées égales à gauche et à droite, en haut et en bas) ; la carte prend la couleur de surface du thème (blanche
  le jour, bleu nuit le soir) pour rester lisible sur le clip ; jusqu'à 1100 px, le hibou est en haut de la page et la
  carte centrée le chevauche. Vérifié : 233 tests Vitest, captures de la connexion aux 4 tailles et à 1101 px, jour et
  soir. PR #72 fusionnée par la session à la demande d'Alseny (la fusion déploie).
- 2026-12-21 (lot 35, fin) — Alseny : « continue sur le reste », « ce que Claude peut faire sans moi, fais-le », outils
  externes bienvenus. **Relecture des pages prof et admin** : plutôt que 144 captures regardées une à une, un script
  (hors dépôt) ouvre chaque page aux 4 tailles, jour et soir, clique chaque onglet et mesure deux choses : ce qui dépasse
  de l'écran, et le contraste de chaque texte avec son fond. 16 pages, 15 constats, tous corrigés puis remesurés à zéro :
  couleurs écrites en dur sur le texte des étapes de publication (1,8 à 2,8 le soir), vert WhatsApp à 4,3 le jour et 3,5
  le soir, onglet « Élèves » qui élargissait la page de 135 px sur téléphone, champ qui dépassait dans « Parcours ».
  Limite du script : il ne juge pas un texte posé sur une image ou un dégradé, ni l'élégance d'une mise en page.
  **Retour en arrière** (remarque d'Alseny avec une capture du lecteur : « il faut trouver mieux que cette ligne ») : la
  ligne « ← Ma classe » devient un bouton `Retour` ; dans le lecteur il ramène au **chapitre** (la ligne sautait à la
  classe), « Ma classe » reste en lien sous le titre ; sur téléphone, une flèche dans la barre du haut évite d'ouvrir le
  sommaire. Trouvé en passant : `e2e/v1.mjs` ne passe plus depuis les lots 21 et 27 (noté dans « À reprendre »).
  Vérifié : 238 tests Vitest (5 nouveaux), construction, captures du lecteur et du carnet. **Reste à décider par
  Alseny** : fonds par matière en vraies vidéos (crédits) ou en dessins animés.
- 2026-12-21 (lot 36) — Alseny : « oui je veux les vraies vidéos ». Budget vérifié avant de dépenser : 9 229 crédits
  ElevenLabs restants jusqu'au 16/01 (un clip : 2 890 réels, 5 780 annoncés par l'estimation) ; vidIQ : 30 crédits le
  clip, 10 en caisse, 150 rendus le 28/12. Choix d'Alseny en QCM : **un clip tout de suite sur ElevenLabs** (Sciences
  physiques, pour juger le rendu), **les trois autres sur vidIQ le 28/12**, pour garder les crédits de voix de ses
  vidéos de parcours. Décisions : la vidéo est celle de la **matière** (une par matière, pas une par chapitre : le coût
  ne grandit pas avec les cours) ; elle remplace le dessin dans les bandeaux de la matière, mais la ligne du lien
  maths-sciences reste ; le clip généré ne bouclait pas (le satellite s'éloigne) : boucle **aller puis retour** faite
  avec ffmpeg, sans crédit ; voile sombre plus dense à gauche pour le texte ; mêmes règles que le hibou (image fixe
  d'abord, petit fichier sur téléphone et en 3G, rien avec « Réduire les animations », l'économie de données ou la 2G).
  Coût : 2 890 crédits. Vérifié : 243 tests Vitest (5 nouveaux, `tests/lot36.test.tsx`, écrits avant), construction,
  captures du chapitre « Cinématique » (ordinateur, téléphone, grand écran le soir ; le clip joue). Aucune route, aucune
  donnée, aucune dépendance.
- 2026-12-21 (navigation dans un parcours) — Alseny, de vive voix : une fois plongé dans un parcours, le retour était
  « une petite écriture en jaune » que tout le monde ne voit pas ni ne comprend ; il faut pouvoir changer de chapitre,
  aller à l'accueil ou voir un exercice. Le bouton du lecteur était déjà en ligne (PR #73) ; restaient deux manques.
  Décisions : dans le lecteur, qui n'a pas le menu de l'application, **trois raccourcis** en haut du sommaire, pris dans
  `liensPour` (les mêmes liens que le menu, donc jamais désaccordés), cachés en « vue élève » du prof ; le **fil
  d'Ariane** de toutes les pages change par le style seul : son premier lien devient un bouton avec une flèche dessinée
  en CSS, aucune page n'est réécrite. Vérifié : 245 tests Vitest (2 nouveaux), captures du lecteur et du chapitre.
- 2026-12-21 (correctif, paquets préchargés) — Alseny ne trouvait pas « Fonctions algébriques » dans Parcours : la page
  montrait « Étude de fonction · v11 ». Cause : `initialiser_plateforme` ne comparait le paquet préchargé qu'à la
  **dernière** version du parcours. Dès que le dépôt d'un parcours avait envoyé une version plus récente, chaque
  déploiement réimportait l'ancien paquet de `contenus_initiaux/` par-dessus : nouveau brouillon avec l'ancien contenu,
  et titre, description et couverture du parcours remis aux anciens (touchés le 21/12 : étude de fonction, nombres
  complexes, physique P1 et P2). Correctif : un paquet préchargé dont l'empreinte a déjà été reçue pour ce parcours
  n'est plus jamais réimporté. Test écrit avant (rouge, puis vert) ; suite serveur complète verte. Les bons contenus
  ont été renvoyés depuis `mathnexus-terminale` (tâche « Plateforme » relancée).
- 2026-12-21 (lots 37 et 38) — Alseny, en relisant « Fonctions algébriques » : l'aperçu de relecture « donne tout » et n'a
  « aucune interaction ». Lot 37 : le mode élève corrige dans le navigateur (l'admin a déjà le droit de lire les bonnes
  réponses) plutôt que de créer des tentatives sur un brouillon (pas de groupe, rien à effacer ensuite). Puis « voir la
  progression des élèves, leurs notes, l'évolution en temps réel » (QCM : grille d'abord, toutes les notes, mise à jour toute
  seule, les trois courbes). Lot 38. Décisions : une seule route qui rend toute la page (relue toutes les 15 s, comme le
  lot 15, sans WebSocket) ; rien de stocké ; dernière tentative de chaque test (une réussite après un échec se voit) ; le test
  d'entrée est montré (« E ») mais hors des moyennes ; date d'un devoir = son rendu ; « en ligne » = activité de moins de
  5 min (étape ouverte, test commencé ou fini) ; le détail d'un élève reste dans la page et renvoie à sa fiche. Vérifié :
  4 tests serveur et 6 tests Vitest nouveaux, suites complètes vertes, captures sur une plateforme locale (grille, détail,
  téléphone, test passé en relecture jusqu'à la correction), aucune erreur dans la console.
- 2026-12-21 (lot 39) — Demandes d'Alseny : changer son mot de passe dans son profil (le reste passe par l'admin), beaucoup
  de jolis thèmes, surtout sombres, dont un noir (« regarde sur Internet »), et le panneau du hibou qui ne se fermait
  qu'en recliquant dessus. Décisions : la route du mot de passe existait depuis la V1 (mot de passe provisoire) : on
  l'expose dans une page « Mon profil » plutôt que d'en créer une autre, et on lui ajoute la limite d'essais qui
  manquait (test écrit avant, rouge puis vert) ; les thèmes reprennent les palettes les plus utilisées en 2026 (recherche
  web : Catppuccin, Tokyo Night, Rosé Pine, Dracula, Nord en tête), sous des noms français, couleurs éclaircies quand le
  contraste ne passait pas (surtout les rouges) ; un thème est une **donnée** (`themes.ts`) et non une feuille de style :
  une seule source pour l'application, les vignettes et les tests, aucune dépendance ; la base sombre ou claire reste
  posée par `data-theme`, si bien que tout ce qui distinguait déjà le jour et le soir (blocs des leçons, cahier) suit ;
  les variables passent par le style de la page (CSSOM, permis par la CSP) ; le choix reste sur l'appareil. Les bandeaux
  du hibou et les vidéos de matière ne changent pas avec le thème. Vérifié : 268 tests Vitest (17 nouveaux, 2 anciens
  mis à jour pour les nouveaux noms), suite serveur complète (4 nouveaux), construction, captures des 14 thèmes sur
  l'accueil élève, du profil (ordinateur, téléphone) et du menu, panneau du hibou fermé au clic ailleurs, aucune erreur
  dans la console.
- 2026-12-22 (barre latérale, lecteur vidéo) — Capture d'Alseny (thème Noir) : barre de défilement horizontale dans la barre
  latérale et liens du bas coupés. Cause mesurée : `.lateral::after` (cercle décoratif) dépasse de 60 px, et
  `overflow-y:auto` rend aussi l'autre sens défilant ; la barre horizontale mangeait en plus 15 px de hauteur. Corrigé par
  `overflow:hidden auto`, et la barre se resserre au-delà de 1100 px de large quand l'écran fait 820 px de haut ou moins :
  tout tient jusqu'à 650 px avec trois espaces (en dessous, et sur la colonne d'icônes, elle défile en hauteur).
  Lot 7, relu avec la documentation de Bunny : notre `Referrer-Policy: same-origin` cachait le site au lecteur, qui peut
  alors refuser la lecture avec « Allowed referrers » ; l'iframe porte maintenant
  `referrerpolicy="strict-origin-when-cross-origin"` (le domaine seul). **Pas essayé avec un vrai compte.** À vérifier ce
  jour-là : la documentation montre aussi l'adresse `player.mediadelivery.net` (nous : `iframe.mediadelivery.net`, encore
  dans leur page sur les jetons). **À décider par Alseny** : Bunny maintenant ou à la première vidéo prête, et ce que montre
  le menu d'ici là (il a d'abord demandé à quoi cela sert ; la page Vidéos n'a pas changé).
- 2026-12-23 (lots 40 et 42) — Alseny a validé la maquette (« tu peux tout coder et tout mettre directement dans l'application »).
  Décisions : l'accueil ne demande plus de choisir (retard ou moins de 48 h, puis leçon, puis devoir lointain, puis erreurs) ;
  le menu simple dépend du **compte** (seulement élève), pas de l'espace, sinon l'admin perdrait son sélecteur ; le hibou du
  coin (lot 35) est retiré parce qu'il couvrait le bouton « Continuer » sur un petit portable, ses humeurs le remplacent ; les
  humeurs viennent du clip existant (aucun crédit) ; la leçon est découpée dans le navigateur, sans toucher aux paquets ni au
  moteur : tout le HTML reste monté, donc un chronomètre ou une réponse survit au changement d'écran ; les blocs sont cachés par
  un **attribut** et non une classe (les composants réécrivent leur `className` en arrivant : vu à l'écran, pas par les tests) ;
  le bouton de fin attend 500 ms après l'arrivée sur le dernier écran (deux touches sur « Suivant » terminaient la leçon) ;
  409 et non blocage : « Passer sans terminer » reste possible ; la police a une licence OFL sans nom réservé, son zéro
  modifié porte un autre nom. Sécurité : aucune route ni donnée nouvelle ; la règle de `valider/` est testée côté serveur.
  Vérifié : 303 tests Vitest, suite serveur complète, construction, captures (360, 820, 1366 px ; clair et sombre ; élève, prof,
  admin). Les profs et l'admin gardent le mot « étape ».
- 2026-12-23 (lot 43) — Après essai du lot 42, Alseny : trop de touches sur « Suivant » ; laisser défiler toute la leçon, puis
  passer à la suivante ; et que ce soit simple sur tablette et ordinateur. Décisions : `lecteur/pages.ts` et « Tout lire »
  retirés plutôt que gardés en option (un réglage de moins) ; le bouton de fin est **après** le texte, pas fixé en bas ; pas
  d'écran de félicitations entre deux leçons d'une même partie (ce serait encore une touche). Revue des écrans élève à 360,
  820, 1180, 1366 et 1920 px (aucun débordement) ; le menu du lecteur est visible dès 641 px. Vérifié : 285 tests Vitest,
  construction, captures. Aucune route, aucune donnée.
- 2026-12-23 (lot 44, plan du lot 41) — Parti pour le plan du lot 41, Alseny a précisé : il est **seul** à mettre des contenus et à
  administrer ; ses collègues relisent et donnent des documents hors de l'application. Le lot 41 passe donc du prof à l'admin.
  Il a aussi demandé de retrouver un parcours sans défiler (« par niveau, par classe, par discipline »). Constat : le filtre
  « Niveau » du lot 24 ne connaissait que le cycle (lycée, prépa…), et les filtres se perdaient en ouvrant un parcours. Décisions :
  boutons plutôt que listes déroulantes (un toucher, et le nombre se voit avant) ; un bouton qui ne donnerait rien est désactivé ;
  la classe vient du `niveau` du paquet (aucun changement de format ni de route) ; l'état local commande l'affichage et l'adresse le
  suit (la frappe reste immédiate), `replace` pour ne pas remplir l'historique ; sur téléphone, une ligne par filtre qui glisse ;
  changer de filtre dans « Rattacher » oublie le parcours choisi. Sécurité : aucune route, donnée ni dépendance ; le retour vers la
  liste n'accepte que des paramètres (`?…`). Vérifié : 295 tests Vitest (11 nouveaux, écrits avant), construction, essai dans Chrome
  sur une plateforme locale (360, 820, 1366, 1920 px, aucun débordement).
- 2026-12-23 (lot 41a) — Tests écrits avant, rouges puis verts. Trouvé en lisant le code : `/gestion/login/` n'avait **aucune** limite
  (l'API en avait une, l'admin Django non) ; le `.env` du serveur, écrit par `05_env.sh`, contient `LIMITE_CONNEXION=5/min`, qui aurait
  gardé la classe bloquée si le nom avait été réutilisé : nouveaux noms, rien à changer sur le serveur ; avec la double
  authentification obligatoire, un compte à mot de passe provisoire était coincé (chaque écran renvoyait à l'autre) : le mot de passe
  d'abord. Décisions : la **dernière** valeur de `X-Forwarded-For` (celle que Caddy ajoute), le reste vient du client ; compteurs par
  `incr` plutôt que la limite de DRF (lire puis réécrire laisse passer des essais simultanés) ; compteur accroché au **compte** et non
  au numéro tapé (prêt pour l'identifiant du 41b : deux façons d'entrer, un seul compteur) ; un numéro sans compte suit les mêmes
  règles ; pendant la pause, même le bon mot de passe est refusé ; un nouveau mot de passe provisoire lève la pause ; le journal note
  la pause d'un compte, jamais un numéro inconnu ; un **middleware** plutôt qu'une permission par vue (un test parcourt les vraies
  routes : une route ajoutée demain est fermée d'office) ; les comptes qui attendaient déjà de changer ont 7 jours à partir de la mise
  en ligne. **Risque accepté** : qui connaît un numéro peut mettre ce compte en pause en se trompant exprès (les sessions déjà
  ouvertes continuent) ; à écrire au modèle de menaces (41e). Restent par adresse et peuvent gêner une classe : inscription (10/h) et
  « Mot de passe oublié ? » (5/h). Vérifié : suite serveur sur SQLite et PostgreSQL, 299 tests Vitest (4 nouveaux), construction, essai
  avec Caddy, gunicorn (3 workers) et Redis réels. Pour 41d : dire « valable 7 jours » dans le message WhatsApp et sur la fiche.
- 2026-12-24 (lot 45) — Alseny : sur la connexion et dans les ronds, il faut toucher le hibou pour qu'il bouge. Cause
  **probable, lue dans le code et non reproduite sur un iPhone** : la vidéo est déjà muette, `playsInline` et `autoPlay`, mais rien
  ne prévoyait un refus de lecture, et iOS refuse en mode économie d'énergie (la vidéo attend alors un toucher). Écartés à la
  lecture : format des MP4 (H.264, 4:2:0, sans son, en-tête au début), service worker (ne touche pas aux vidéos), CSP. Décisions :
  image animée WebP plutôt qu'un GIF (plus lourd) ou qu'une lecture au premier toucher (c'est ce qu'il ne veut plus) ; seulement
  après un refus, donc rien de plus à télécharger ailleurs ; une seule taille par clip (24 à 192 Ko pour le hibou, 510 Ko pour le
  fond de Sciences physiques) ; une lecture seulement interrompue (`AbortError`) garde la vidéo ; l'image fixe reste dessous.
  Vérifié par la CI (la session n'atteignait pas le registre npm). **Reste** : l'essai d'Alseny sur son iPhone. Aucune
  route, aucune donnée, aucune dépendance.
- 2026-12-25 (reconnexion) — Alseny : des comptes de la classe ECG1 se connectent une fois, puis « identifiants incorrects ». Le
  serveur est juste (reproduit le 23/12) ; cause **probable, non confirmée sur un vrai compte** : le provisoire est remplacé à la
  première connexion, et le navigateur le repropose, car aucun des deux formulaires de changement ne contenait l'identifiant.
  Décisions : champ `username` caché mais présent ; numéro écrit **comme il a été tapé** (sinon le navigateur crée un second
  compte à côté de l'ancien), gardé en mémoire seulement ; rappel sous une connexion refusée, le même pour tous (il ne révèle pas
  si le compte existe). Durée des sessions : 2 h sans activité pour l'admin et les profs essayées dans la PR, puis
  Alseny a choisi de rester à la référence (ASVS 3.3.2) : **30 min**, rien ne change. Tests écrits avant.
- 2026-12-25 (lot 41b) — Tests écrits avant, rouges puis verts. Trouvé en lisant le code : `exporter_base` désigne un compte par sa clé
  naturelle, qui était le téléphone ; un compte sans numéro aurait perdu ses liens dans une copie de la base → `natural_key` redéfinie.
  Décisions : `isnull` écrit dans la contrainte (en SQL, une contrainte dont le résultat est NULL est acceptée) ; 4 caractères sans voyelle ni
  signe ambigu (27⁴ ≈ 531 000 par prénom ; l'identifiant n'est pas un secret) ; premier prénom seulement ; saisie tolérante (majuscules,
  accents, espace, tiret oublié), sans risque de confusion : un identifiant commence par une lettre, un numéro n'en a aucune ; un seul
  compteur d'essais par compte, quelle que soit la façon d'entrer ; l'API accepte encore `telephone` (application en cache) ; clavier
  complet à la connexion (le clavier des numéros n'a pas de lettres). Vérifié : 626 tests serveur (SQLite et PostgreSQL 16), 323 tests
  Vitest, construction, essai dans Chrome à 360 px (provisoire → nouveau mot de passe). Aucune dépendance.
  **Pour 41c** : aucune route ne crée encore ces comptes ; `_eleve`, la recherche et `_Modification` (`vues_eleves.py`), `suivi/vues.py` ne
  connaissent que le téléphone ; `nouvel_identifiant` puis `create_user` : deux créations simultanées peuvent tirer le même (la base
  refuse, à réessayer) ; un mot de passe égal à l'identifiant ou au numéro n'est pas refusé (`UserAttributeSimilarityValidator` ne regarde
  que les champs standards de Django). **Pour 41d** : types `EleveAdmin` et suivi, `messageMotDePasse`, « Mot de passe oublié ? », `Guide`.
- 2026-12-28 (nom de la classe du master) — Demandé par Alseny : « M1 MCS — Alseny » devient « Recherche MCS Alseny DIALLO ».
  Renommée sur place par `preparer_pilote` au déploiement (`ancien_prefixe`, comme la classe prépa) : même code d'inscription, mêmes
  parcours, même progression. Changer le nom seulement en base aurait fait recréer l'ancienne classe au déploiement suivant.
  Test écrit avant. Aucune route, aucune migration, aucune dépendance.
- 2026-12-29 (lot 36, fin) — Tâche planifiée du 21/12 : solde vidIQ de 160 crédits, donc les trois clips manquants faits
  (3 × 30 crédits, 768p ; l'outil proposait par défaut un brouillon 480p à 15 crédits, écarté : il aurait fallu l'agrandir pour
  le bandeau de 1280 px). Mêmes consignes que le satellite : sujet à droite, gauche sombre et calme pour le texte, sans texte
  ni son. Décisions : clips rognés de 1344 × 768 à 16:9 (6 px en haut et en bas) ; image animée à 8–12 images/s selon le
  clip pour rester sous la limite du test (600 Ko) ; mots de la table : `reseau`, `securite`, `crypto` / `informatique`,
  `algorithm`, `programm` / `math` (« Informatique » ne contient pas « math »). Vérifié : 2 tests Vitest de plus, suite
  complète (325), `tsc -b`, construction, captures des trois chapitres de « M1 MCS » sur ordinateur et téléphone (vidéo jouée,
  petits fichiers sur téléphone, aucune erreur dans la console). Aucune route, aucune donnée, aucune dépendance.
- 2026-12-29 (lot 46) — Demande d'Alseny : supprimer ses parcours inutilisés (P1, P2) et pouvoir corriger un rattachement fait par
  erreur. Choix en QCM : avec du travail d'élèves, montrer la perte puis faire retaper le titre (plutôt que refuser). Trouvé en lisant le
  code : P1 et P2 sont préchargés **et** rattachés d'office à « Terminale S2 » ; chaque déploiement les aurait fait revenir, supprimés ou
  détachés. Décisions : une table `Retrait` (slug, classe ou vide) plutôt que lire le journal d'audit (un journal ne commande rien) ; le
  slug et non une clé étrangère, car la ligne survit au parcours ; 409 à l'envoi automatique, que le moteur affiche déjà sans échouer ; la
  suppression retient aussi les classes du parcours, sinon un import à la main le remettrait dans l'une d'elles ; les tentatives sont
  effacées exprès avant le parcours (`PROTECT`) ; les essais d'un prof ne comptent pas comme du travail ; les vidéos restent. Sécurité :
  admin seul (testé sans compte, élève, prof), titre vérifié par le serveur, journal `parcours_supprime` avec des nombres seulement.
  Limite : supprimer depuis `/gestion/` ne crée pas de `Retrait`. Tests écrits avant (8 serveur, 6 Vitest) ; essai dans Chrome
  (suppression, détachement, puis les deux commandes du déploiement relancées : rien ne revient). Aucune dépendance.
- 2026-12-30 (lot 47) — Alseny : ses élèves utilisent l'application, il veut voir leur évolution et tout ce qu'ils font. Existait déjà : le
  suivi d'un parcours (lot 38), le tableau de classe, la fiche élève ; manquait une vue sur toutes les classes et l'histoire au-delà de 24 h.
  Décisions : lectures par lots (un test borne le nombre de requêtes, quel que soit le nombre d'élèves), relue chaque minute ; un prof ne voit
  que le travail de ses matières (règle du lot 19) ; l'admin élève de sa classe privée n'apparaît pas dans son propre suivi ; tendance = les
  3 dernières notes contre les 3 d'avant (2 contre 2 entre 4 et 5 notes), rien en dessous, 1 point d'écart ; un test repassé compte une fois ;
  les exercices d'une leçon et d'un jour font une ligne ; mêmes pages sous deux adresses pour garder le bon menu. Trouvé en regardant les
  écrans : `depuis()` comptait des tranches de 24 h (« aujourd'hui » pour hier soir) → jours du calendrier, partout ; la tuile de l'accueil
  admin ne compte que les connexions (sessions de 30 jours) → renommée ; le tableau caché des courbes élargissait la page de 192 px sur
  téléphone. Sécurité : lecture seule, 404 hors périmètre (testé : élève, prof d'une autre classe, d'une autre matière), filtres
  validés, textes affichés par React (pas de HTML). Tests écrits avant (10 serveur, 6 Vitest) ; essai dans Chrome (1366 et 360 px).
  Aucune migration, aucune dépendance.
- 2026-12-30 (lot 41c) — Double authentification : d'abord exigée partout par une permission à part (premier QCM), puis **retirée le jour
  même** à la demande d'Alseny : il utilise beaucoup le site, la session se ferme après 30 min, son téléphone s'éteint. La permission
  était inutile : le middleware du lot 5 ferme déjà ces actions quand `TOTP_OBLIGATOIRE=1` (testé dans les deux positions). **Risque
  accepté** pendant le test, à écrire au 41e : le seul mot de passe de l'admin protège des comptes de mineurs. Piste écartée pour l'instant :
  retenir un appareil 30 jours. Autres choix en QCM : une liste de 1 à 60
  élèves ; accord du parent en deux champs du compte ; numéro perdu : on peut le retirer. Tests écrits avant, rouges puis verts. Décisions : `mineur`
  obligatoire dans la demande (jamais supposé majeur, contrairement à l'import de listes) ; verrou sur la classe pendant la création (bouton
  touché deux fois : la seconde demande voit les homonymes, testé avec deux envois simultanés sur PostgreSQL) ; seul `null` retire un numéro,
  `""` reste une erreur (l'écran actuel l'envoie si la case est vidée par mégarde) ; l'accord n'est exigé que d'un mineur **sans**
  téléphone, les comptes d'avant gardent leurs règles ; ajouter un numéro garde l'identifiant (les deux ouvrent le compte) ; le mot de passe
  est comparé en le lisant comme une saisie de connexion (`lire_saisie`), donc toutes les écritures sont refusées. Journal
  `eleve_cree_sans_telephone` : classe et accord, ni nom, ni numéro, ni identifiant. Le test de migration du 41b lisait le modèle
  d'aujourd'hui sur une base à la `0006` : corrigé. Vérifié : 698 tests serveur (PostgreSQL 16 ; 697 et 1 sauté sur SQLite) ; 60 comptes en 8 s
  environ (Argon2id, limite de gunicorn : 60 s). Aucune dépendance, aucun écran changé.
  **Pour 41d** : écran de création (dire d'attendre pour une classe entière ; 409 → montrer les lignes et confirmer), fiches à imprimer
  (identifiant, mot de passe, « valable 7 jours »), bouton « Retirer le numéro » (`telephone: null` et, pour un mineur, `accord_parent`),
  numéro absent dans `Eleves.tsx` et `Suivi.tsx` (champ `required`, liens WhatsApp, `messageMotDePasse`), 403 `totp_requis` → lien vers
  Sécurité, `auth/mot-de-passe-oublie/` qui ne lit encore qu'un numéro, `/conditions` (`cgu_acceptees_le` reste vide pour ces comptes),
  `Guide`. **Pour 41e** : l'accord est déclaré par l'admin, pas prouvé.
- 2026-12-30 (lot 48) — Alseny : pourquoi le code Python ne s'exécute pas dans la plateforme ? Décisions : un **exercice** de plus (format 5) plutôt
  qu'un composant à part, donc correction cachée, indices, révisions, maîtrise et suivi déjà faits ; exécution dans le navigateur plutôt que sur le
  serveur (aucun code d'élève sur la machine qui porte les données) ; cadre à origine séparée et **sans réseau** : la page lit les fichiers de
  Python et les passe par message, la CSP de l'application ne s'ouvre pas à WebAssembly ; Caddy met `sandbox` sur l'adresse du cadre, même
  ouverte directement ; corrigé proposé après un premier test raté ; brouillon gardé sur l'appareil ; l'admin essaie dans la relecture sans rien
  enregistrer. **Risque accepté** : un élève peut fausser son propre verdict (entraînement, comme les constructions). Trouvé en route : le service
  worker aurait gardé le cadre comme page d'accueil hors ligne ; un `<pre>` dans un corrigé élargissait la page sur téléphone. Vérifié : suites serveur
  et front, essai dans Chrome derrière le vrai Caddyfile (360 et 1366 px, jour et soir), attaques depuis Python et depuis le cadre
  (`e2e/atelier-python.mjs`). **Non essayé** : un vrai iPhone, une connexion 3G. Aucune dépendance npm ni pip ; 13 Mo de fichiers dans le dépôt.
  Le moteur doit recopier `paquet.py` et `banc.py` (sa tâche `contrat` est rouge d'ici là).
- 2026-12-23 (connexion à Bunny) — Alseny veut brancher Bunny maintenant. Avant la création du compte, code relu avec la
  documentation du jour, deux défauts corrigés, tests écrits avant : (1) `tus.ts` ne signait que la création de l'envoi, or
  Bunny contrôle la signature sur chaque POST, PATCH et HEAD ; (2) le lecteur est à `player.mediadelivery.net` (l'ancienne
  adresse n'est plus dans leur documentation) : `bunny.py`, `composants.ts` et la CSP changent ensemble, et un test compare
  la CSP aux adresses du code. Ajout de `deploiement/serveur/09_bunny.sh` : saisie masquée des clés, contrôle de la clé
  API avant d'écrire, `.env` remplacé d'un coup. Aucune dépendance. **Pas encore essayé avec un vrai compte** : reste le
  geste 14 (compte, script, première vidéo).
- 2026-12-30 (Bunny, mise en ligne) — PR #83, ouverte depuis le 23/12, remise à jour sur `main` et fusionnée : Alseny va ajouter des vidéos de
  cours et des PDF. Constat : les vidéos des parcours préchargés (49 adresses dans `contenus_initiaux/`) sont lues depuis
  `alsenytech.github.io` (GitHub Pages), **pas** depuis le serveur ; seuls les petits clips de décor en viennent. Limites de Pages : 1 Go
  par site, 100 Go de trafic par mois (souple), accès public. Les nouvelles vidéos vont chez Bunny, les anciennes ne bougent pas ; les PDF
  (10 Mo au plus) restent sur le serveur. CSP : l'atelier Python du lot 48 et le nouveau lecteur ensemble. Reste le geste 14.
- 2026-12-30 (lot 49) — Alseny : dans « Mes études », l'application lui répond « Essai du prof : rien n'est enregistré » ; il devrait créer un second
  compte. Cause : un admin est « prof » de toutes les classes (`groupes_enseignes`), donc aussi de celle où il est élève ; le navigateur faisait
  déjà la différence, pas le serveur. Décisions : séparer deux questions, « que peut-il voir ? » (inchangé : l'admin lit et ouvre tout, même dans
  sa classe) et « son travail compte-t-il ? » ; l'inscription d'élève **validée** décide, vérifiée par le serveur, sans réglage dans
  l'adresse ; un essai resté ouvert n'est ni repris ni montré comme un résultat. Ce qui a été fait avant n'a pas été gardé et ne peut pas être
  retrouvé. Tests écrits avant (`progression/tests/test_mes_etudes.py`). Aucune route, aucune migration, aucune dépendance.
- 2026-12-30 (lots 50 et 51) — Alseny : la question d'un élève disparaît après « Vu », personne ne peut y répondre ; il veut une IA en premier, le prof
  ensuite, et surtout que la question soit **posée là où l'élève travaille**, sans qu'il ait à se réexpliquer. Cela change la décision du lot 30 (« pour les
  élèves, l'IA reste à l'atelier »). Décisions : un seul bouton toujours visible qui repère la partie à l'écran, plutôt qu'un bouton par titre (écran
  chargé) ou une page de discussion (écartée par Alseny) ; un bouton de plus par exercice ; le passage est copié dans la question (la leçon peut
  changer) ; vocaux au prof seulement ; accord du hibou à part de celui des copies ; réponse dans Celery (quatre à la fois, abandon à 3 min) pour que
  des élèves qui attendent l'IA ne bloquent pas gunicorn ; pas de `Range` dans Django, donc écrit à la main (Safari en a besoin pour un son) ; micro
  ouvert à l'application seule dans Caddy, `blob:` ajouté à `media-src` pour se réécouter. Tests écrits avec le code, pas avant. Trouvé en
  essayant : l'historique n'était plus trié (Django oublie l'ordre du modèle dans une requête qui compte) ; fermer une `FileResponse` au milieu
  d'une requête ferme aussi la base (vu sur PostgreSQL seulement). **Limites** : un devoir **sans** chronomètre ne ferme pas le hibou (rien ne dit qu'une
  photo vient d'un devoir) ; l'accord est déclaré par l'admin, pas prouvé. **Non essayé** : un vrai modèle, un vrai iPhone, un vrai Android.
  Vérifié : 818 tests serveur (PostgreSQL 16), 366 Vitest, essai complet dans Chrome derrière le vrai Caddyfile avec Redis et Celery (360, 820,
  1366 px, jour et soir). Aucune dépendance.
- 2026-12-31 (lot 52) — Alseny : le message aux parents doit être plus détaillé, surtout sur les parcours. Constat : une seule ligne « N étapes
  terminées », absente quand il n'y en avait aucune, et comptée sur **toutes** les classes de l'élève. Choix en QCM : la version la plus riche,
  avec les savoir-faire. Décisions : le détail seulement pour les parcours travaillés (un message WhatsApp doit rester lisible), 5 leçons
  et 4 savoir-faire cités au plus ; « leçon » et non « étape », le mot de l'élève ; dernière note d'un test, avec le nombre d'essais ; test
  d'entrée non montré (diagnostic) ; un exercice refait compte une fois ; un rattrapage ne compte que s'il est demandé ou commencé, donc le
  total peut être plus petit que celui de la fiche, qui les compte tous. Les savoir-faire n'existent que dans les parcours au format 4 ou plus.
  Sécurité : route inchangée, 404 hors périmètre, matières du prof (tests). Tests écrits avant (13). 830 tests serveur (SQLite), 366 Vitest.
  Aucune migration, aucune dépendance. À vérifier avec Alseny : les zéros absents de sa capture (la police s'affiche bien dans Chrome).
- 2026-12-31 (allumer le hibou) — Alseny a un abonnement Claude Max, qui comprend des crédits mensuels pour l'API : pas d'IA gratuite (les offres
  gratuites peuvent s'entraîner sur ce qu'on leur envoie, ici des données de mineurs). `10_hibou.sh`, sur le modèle de `09_bunny.sh` :
  saisie masquée, essai réel avec le modèle choisi avant d'écrire, `eteindre`. Sonnet 5.6 conseillé, Haiku 5.5 au choix. Refuse un
  jeton d'abonnement (`sk-ant-oat…`). Premier essai d'Alseny : le script exigeait `sk-ant-api`, or la Console donne maintenant des clés
  personnelles `sk-ant-usr` ; corrigé (tout `sk-ant-` sauf jeton et clé d'administration, l'appel réel tranche). **Avant les élèves** : exigences d'Anthropic pour les applications destinées
  aux mineurs (aide 9307344) à comparer avec l'existant ; manquent une fiche de bon usage de l'IA et la conformité écrite dans `/conditions`.
- 2026-12-31 (premier essai du hibou) — Réponse juste et courte, liée à la leçon. Deux défauts sur la capture d'Alseny. (1) Code montré avec ses
  accents graves : `lecteur/TexteMessage.tsx` met en forme `code` et blocs, toujours comme du texte. (2) **Zéros blancs** (déjà vus au lot 52) :
  cause **probable, non reproduite** (Chrome sous Linux les affiche), la police d'un seul signe du lot 40 ; le zéro sans barre est maintenant dans
  la police entière (`mathnexus-texte-*.woff2`, nouveaux noms pour passer les caches). À confirmer sur le PC d'Alseny. Flèche ajoutée au repli
  « Le passage du cours ». 370 tests Vitest. Aucune route, aucune dépendance.
- 2026-12-31 (textes du hibou, **à relire par Alseny avant la mise en ligne**) — Zéros confirmés sur son PC : la police d'un seul signe était bien en
  cause. Fiche publique `/guide-hibou` (`pages/FicheHibou.tsx` ; pas `/hibou`, dossier des images), liée depuis le panneau de question, le guide et
  les règles ; `/conditions` nomme Anthropic, dit ce qui part et combien de temps c'est gardé, et a une partie « moins de 18 ans ». **Changer ce que
  `ia/hibou.py` envoie, c'est relire ces deux pages.** Reste à Alseny : la CDP (loi 2008-12), car ces échanges partent aux États-Unis.
