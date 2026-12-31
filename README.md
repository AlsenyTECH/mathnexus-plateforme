# Plateforme Mathnexus

Plateforme à comptes pour les classes de Mathnexus Education : chaque élève arrive directement
dans sa classe et n'y voit que ses ressources. Construite sur un **noyau commun** qui servira
ensuite SANGEL (organisations, groupes, rôles, offres, paiement, médias, progression, IA).

Conception et travail restant : document « Dev-app — organisation et travail restant (MathNexus) » (projet Claude
*dev-app*), avec le `CLAUDE.md` de ce dépôt.

## État : V1 finie, en service sur son serveur

La V1 tourne sur le serveur Docker Compose (lot 1), à `https://app.<domaine>` depuis la bascule du lot 1f ; Vercel
n'est plus utilisé (projets en pause, code retiré). Les photos de copies et les sujets joints vivent sur un volume
disque privé (lot 1c), sauvegardé chaque nuit avec la base (lot 1e).

| Fait | Détail |
| --- | --- |
| Comptes | Connexion par téléphone (normalisé au format international) ou par identifiant (`awa-k7m4`, élève sans téléphone, lot 41b), Argon2id, statuts en attente / actif / suspendu / archivé |
| Inscription | Formulaire public, code de classe, validation automatique pour un établissement sous contrat, téléphone parent obligatoire pour un mineur, acceptation des conditions datée |
| Validation | File des comptes en attente, validation avec choix de la classe, refus (suppression du compte), suspension et réactivation |
| Import | Liste de classe en une fois, mot de passe provisoire montré une seule fois, changement obligatoire à la première connexion, tout ou rien |
| Classes | Organisations, années scolaires, groupes avec code d'inscription lisible et régénérable, rôles élève / prof par groupe |
| Redirection | Admin, compte en attente, mot de passe à changer, prof, une classe, plusieurs classes (dernier choix retenu), aucune classe |
| Sécurité | Sessions par cookie HttpOnly + CSRF, limites de connexion (5 essais par minute et par compte, 60 par adresse, pause de 15 min après 10 échecs), mot de passe provisoire valable 7 jours et à changer avant tout le reste, deux appareils au plus par compte, périmètre vérifié côté serveur (404 hors périmètre), journal d'audit, réglages durcis hors DEBUG |
| Contenus | Paquets de parcours (manifeste + fragments HTML) validés à l'import : aucun script, gestionnaire d'événement ou URL `javascript:` ne passe ([format](backend/contenus/FORMAT_PAQUET.md), formats 1 et 2) ; import par l'admin ou par clé de déploiement ; versions en brouillon, aperçu, publication ; paquets reproductibles (même contenu → même empreinte) |
| Évaluations | Format 2 : évaluations en données (choix unique ou multiple, points, seuil, durée, explications). Bonnes réponses gardées sur le serveur jusqu'à la fin de la tentative ; score et échéance calculés par le serveur ; temps par question mesuré par le navigateur (onglet visible) et plafonné par le serveur ; tentatives illimitées, reprise après rechargement ; résultats et temps dans l'admin Django |
| Partage | Un parcours rattaché à plusieurs classes ; ouverture de toutes les étapes, ou progressive par le prof ; niveaux d'accès public, inscrit, premium ; vitrine publique sans compte |
| Progression | Étapes ouvertes et validées par élève, accrochées aux clés stables : rien n'est perdu quand une nouvelle version est publiée ; tableau de progression du prof |
| Parcours | Construits par le moteur (`AlsenyTECH/mathnexus-moteur`) depuis le dossier `plateforme/` de chaque dépôt de parcours (lot 4) ; envoyés en brouillon par la tâche « Plateforme » de ces dépôts |
| Devoirs | Le prof donne un travail (libre, étape ou évaluation) à la classe ou à un élève, avec date limite ; devoir chronométré avec sujet caché jusqu'à « Commencer » et sujet joint (photo ou PDF) ; l'élève rend un texte et des photos de sa copie ; le prof corrige (note, commentaire, correction, stylo sur la photo, commentaires réutilisables, « copie suivante ») ; liste « À corriger » |
| Application installable | `manifest.webmanifest` et service worker écrit à la main (`public/sw.js`) : coquille hors ligne, `/assets/` en cache, jamais `/api/` ; rappels en notification quand l'application est ouverte |
| Séance du jour | En tête de la classe de l'élève : devoirs dus, révisions du carnet, étapes suivantes |
| Carnet d'erreurs | Questions ratées des évaluations format 2 ; révisions à 1, 3 et 7 jours, maîtrisée après 3 réussites (synchronisé à la lecture, sans tâche planifiée) |
| Suivi | Tableau de classe, fiche élève, bilan parent prêt à envoyer par WhatsApp (calculés, rien de stocké) ; mot de passe provisoire donné par l'admin |
| Classes du pilote | `preparer_pilote` (lancée au déploiement) crée « Parcours prépa », « Terminale S2 » et « Recherche MCS Alseny DIALLO » (privée) et y rattache les 14 parcours préchargés (`backend/contenus_initiaux/`) |
| Fichiers (lot 1c) | Photos de copies et sujets joints sur le disque du serveur, dans un dossier privé (volume `fichiers`, 700/600, noms tirés au hasard) : jamais servis par Caddy, seulement par l'API après vérification des droits. Type lu dans les octets (JPEG, PNG, WebP ; PDF pour les sujets), tailles limitées, **métadonnées retirées** (GPS, appareil, date ; l'orientation des JPEG est gardée), fichier abîmé refusé, refus net si le disque est presque plein. `manage.py verifier_fichiers` contrôle que chaque ligne a son fichier |
| Sauvegarde (lot 1e) | Chaque nuit, base et volume `fichiers` chiffrés au vol par age pour une clé publique (la clé privée reste hors du serveur), envoyés dans Backblaze B2 (14 jours, et 12 mois pour la copie du 1er), empreintes vérifiées ; rotation par B2, Object Lock en mode compliance. `mathnexus-restaurer` : téléchargement, essai complet dans une pile Docker jetable, reprise sur un serveur neuf ; `manage.py verifier_fichiers` contrôle qu'une base restaurée retrouve ses fichiers. Voir `deploiement/README.md`, section 7 |
| Bascule (lot 1f) | `deploiement/serveur/bascule.sh tout app.<domaine>` : passage au domaine (DNS et HTTPS vérifiés), scénario V1 sur le domaine avec des comptes d'essai effacés juste après (`manage.py preparer_essai_v1`), bilan de la base de Vercel (`manage.py bilan_base`) et copie si elle contient des données réelles (`exporter_base` / `importer_base --remplacer` : une seule transaction, photos de l'ancienne colonne de Vercel rangées sur le disque), sauvegarde, vérification. Voir `deploiement/README.md`, section 8 |
| Tests | 259 tests serveur + 1 pour l'outil + 198 pour le déploiement (relancés le 4 décembre 2026 sur SQLite et PostgreSQL 16 ; la CI passe aussi les tests serveur sur PostgreSQL 16, démarre la pile Docker et vérifie les workflows avec actionlint) ; chaque règle d'accès cassée volontairement fait échouer au moins un test |

| Application | React + TypeScript (Vite) : connexion, inscription avec code de classe, attente, redirection ; tableau de bord de classe, sommaire, lecteur d'étape au style cahier (formules KaTeX, graphiques interactifs et évaluations chronométrées repris des parcours d'origine) ; espace prof (progression, ouverture des étapes) ; admin (comptes en attente, classes et codes, import de listes, contenus et publication) |
| Front | Pages prof, admin et lecteur chargées à la demande (88 Ko compressés pour entrer) ; contenu nettoyé par DOMPurify en plus du contrôle serveur ; composant évaluation partagé avec le moteur (`src/partages/`) ; style des blocs du moteur (`style/blocs.css`) ; 34 tests Vitest |
| Bout en bout | `frontend/e2e/scenario.mjs` déroule dans Chrome le parcours complet élève → admin → prof sur les vrais parcours, y compris sur la version de production avec la CSP de Caddy ; `frontend/e2e/evaluation.mjs` passe une évaluation (reprise, correction, chronomètre) ; `frontend/e2e/atelier-python.mjs` essaie l'atelier Python et attaque son cadre isolé (derrière Caddy) ; `frontend/e2e/devoirs.mjs` et `frontend/e2e/v1.mjs` déroulent les devoirs et la V1 complète (comptes d'essai décrits en tête de chaque script) |

À venir : fin de la mise sur serveur (bascule du domaine, surveillance), Celery et Redis, vidéos protégées
(Bunny Stream), tableau des résultats d'évaluation pour le prof hors de l'admin Django, application installable hors
ligne. Le détail et l'ordre des lots sont dans le document de conception.

## Démarrer en local

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
export DJANGO_DEBUG=1
python manage.py migrate
python manage.py createsuperuser      # demande le téléphone, le prénom, le nom
python manage.py runserver
python -m pytest                      # les tests
```

Administration Django : http://localhost:8000/gestion/ (créer l'organisation, l'année et les classes).
Le numéro se tape avec ou sans `+221` (`775148833` suffit).

Essayer les évaluations en local (développement seulement) :

```bash
python manage.py preparer_demo        # classe « Démo évaluations », parcours d'essai, un élève (mot de passe affiché)
python manage.py paquet_exemple /tmp/exemple-format2.zip   # le paquet d'essai au format 2, seul
python manage.py paquet_exemple --format4 /tmp/exemple-format4.zip   # format 4 : exercices suivis, graphique, construction
python manage.py paquet_exemple --format5 /tmp/exemple-format5.zip   # format 5 : atelier Python
python manage.py preparer_essai_v1    # comptes d'essai de e2e/v1.mjs (ligne MDP_…=… GROUPE_DEMO=… à mettre devant node)
```

Sous Windows (invite de commandes) : `py -m venv .venv`, `.venv\Scripts\activate`, `set DJANGO_DEBUG=1`.

L'application (dans un second terminal) :

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 ; Vite relaie /api vers Django (port 8000)
npm test           # tests Vitest
```

Avec Docker (PostgreSQL, Redis, API et Caddy qui sert l'application) : `cp .env.example .env`, remplir les
valeurs avec `DOMAINE=:80`, `PORT_HTTP=8080`, `DJANGO_SSL_REDIRECT=0`, `DJANGO_ALLOWED_HOSTS=localhost`, puis
`docker compose up --build`, et ouvrir http://localhost:8080.

## Production

`docker-compose.yml` est le fichier de production (PostgreSQL 16, Redis persistant, API, Caddy avec HTTPS
automatique). Mise en service du serveur, pas à pas : [deploiement/README.md](deploiement/README.md) (SSH par
clé seule, pare-feu 22/80/443, swap, Docker, `.env`, vérification complète par
`deploiement/serveur/verifier_serveur.sh`). Tests : `python -m pytest deploiement/tests`.

**Déploiement automatique** (lot 1d) : après une CI entièrement verte sur `main`, GitHub Actions
(`.github/workflows/deployer.yml`) met le serveur sur ce commit exact, par une clé SSH qui ne peut lancer que
`deploiement/serveur/deployer.sh` (copie de la base, reconstruction, vérification HTTPS, retour automatique à la
version d'avant en cas d'échec). Retour manuel : onglet Actions → Déploiement → « revenir ». Mise en place :
[deploiement/README.md](deploiement/README.md#6-déploiement-automatique-lot-1d).

## API

Toutes les routes sont sous `/api/`. L'application appelle d'abord `GET auth/csrf/`, puis envoie
l'en-tête `X-CSRFToken` sur chaque requête qui modifie quelque chose.

| Route | Qui | Rôle |
| --- | --- | --- |
| `POST auth/inscription/` | public | Créer un compte (avec ou sans `code_classe` ; un code `PROF-…` d'invitation crée un prof actif, lot 19) |
| `GET auth/session/` | public | Qui est connecté (200 même sans session) ; `expiree: true` une fois après une session fermée pour inactivité ou durée (lot 24) |
| `POST auth/connexion/` | public | `{identifiant, mot_de_passe}`, où `identifiant` est le numéro ou l'identifiant (`telephone`, ancien nom du champ, reste accepté). Ouvrir une session ; renvoie `destination`, ou `{totp: true}` si le compte a la double authentification. 429 et `Retry-After` : 5 essais/min par compte, 60/min par adresse, 15 min de pause après 10 échecs (mêmes règles sur `/gestion/login/`). 403 : compte suspendu, ou mot de passe provisoire de plus de 7 jours |
| `POST auth/totp/` | public (après le mot de passe) | `{code}` : code TOTP ou code de secours ; ouvre la session (10/min, 5 essais) |
| `POST auth/deconnexion/` | connecté | Fermer la session |
| `GET moi/totp/` | connecté | `{active, concerne, obligatoire, codes_secours_restants}` |
| `POST moi/totp/enrolement/` | connecté | `{mot_de_passe}` → `{secret, uri}` (clé à saisir, lien otpauth://) |
| `POST moi/totp/activer/` | connecté | `{code}` → `{codes_secours}` (montrés une seule fois) |
| `POST moi/totp/codes-secours/` | connecté, TOTP actif | `{code}` → nouveaux codes de secours |
| `POST moi/totp/desactiver/` | connecté, TOTP non obligatoire | `{mot_de_passe, code}` |
| `POST moi/deconnecter-autres/` | connecté | ferme les sessions des autres appareils du compte (lot 24) ; renvoie `{deconnectes}` |
| `POST auth/mot-de-passe-oublie/` | public (5/h) | « Mot de passe oublié ? » : crée une demande pour l'admin ; même réponse que le numéro ait un compte ou non (lot 25) |
| `GET admin/eleves/` | admin | comptes des élèves ; filtres `q` (nom, numéro, identifiant), `groupe`, `statut` (sans : archivés exclus), `demande=1` (lot 25) |
| `POST admin/eleves/` | admin | Lot 41c : créer 1 à 60 comptes sans téléphone, tout ou rien : `{groupe, eleves: [{prenom, nom, mineur, telephone_parent, accord_parent}], confirmer_homonymes?}` ; renvoie `eleves` avec `identifiant` et `mot_de_passe_provisoire` (montré une fois, 7 jours) ; 400 : erreurs par rang de ligne ; 409 `homonymes` : `lignes` (rangs) |
| `GET`, `PATCH`, `DELETE admin/eleves/<id>/` | admin | un élève ; modifier prénom, nom, téléphone (`null` : numéro retiré, l'élève reçoit un identifiant), `mineur` + `telephone_parent`, `accord_parent` (obligatoire pour un mineur sans téléphone) ; supprimer définitivement avec `{confirmation: "Prénom Nom"}` (compte et travail, fichiers compris) |
| `POST admin/eleves/<id>/archiver/`, `…/desarchiver/` | admin | archiver (plus de connexion, sort des listes, travail gardé) ou réactiver |
| `POST admin/eleves/<id>/classes/`, `DELETE admin/eleves/<id>/classes/<groupe>/` | admin | ajouter à une classe (validé), retirer d'une classe |
| `GET moi/` | connecté | Profil et `destination` |
| `POST moi/mot-de-passe/` | connecté | Changer le mot de passe (déconnecte les autres appareils). Tant qu'un mot de passe provisoire n'est pas changé, toute autre route répond 403 `mot_de_passe_a_changer` (sauf `auth/…`, `moi/`, `sante/`, `erreurs-client/`) |
| `POST moi/groupe-courant/` | élève | Choisir la classe de travail |
| `GET groupes/`, `GET groupes/<id>/` | connecté | Ses classes |
| `GET groupes/<id>/membres/` | prof du groupe, admin | Les élèves de la classe |
| `GET admin/comptes-en-attente/` | admin | File de validation |
| `POST admin/comptes/<id>/valider/` | admin | Valider (`groupe` si l'élève n'a pas donné de code) |
| `POST admin/comptes/<id>/refuser/` | admin | Refuser et supprimer |
| `POST admin/comptes/<id>/suspendre/`, `.../reactiver/` | admin | Suspendre, réactiver |
| `GET/POST admin/groupes/`, `GET/PATCH admin/groupes/<id>/` | admin | Gérer les classes |
| `POST admin/groupes/<id>/dupliquer/` | admin | `{nom, annee}` : nouvelle classe, mêmes parcours et profs, sans élèves, nouveau code |
| `POST admin/groupes/<id>/regenerer-code/` | admin | Nouveau code d'inscription |
| `POST admin/groupes/<id>/importer/` | admin | Importer une liste d'élèves |
| `POST admin/groupes/<id>/profs/` | admin | Ajouter un prof au groupe (`matieres` : ids ; sinon toutes celles de la classe) |
| `GET admin/matieres/` | admin | Les matières (formulaires d'affectation) |
| `GET/POST admin/profs/` | admin | Lot 19 : profs et leurs affectations ; créer un compte de prof (`affectations: [{groupe, matiere}]`, mot de passe provisoire renvoyé une fois) |
| `POST admin/profs/<id>/affectations/`, `DELETE .../affectations/<id>/` | admin | Affecter un prof à une matière dans une classe, retirer (la dernière matière retire la classe) |
| `GET/POST admin/invitations-profs/`, `DELETE .../<id>/` | admin | Codes d'invitation des profs (classe + matière, 7 jours, une fois ; code montré une seule fois) |
| `GET groupes/<id>/parcours/` | connecté | « Mes cours » : parcours de la classe, avancement, `theme`, `niveau`, `couverture`, `nb_parties`, `nb_etapes`, `duree_min`, `reprendre`, `derniere_activite` |
| `GET groupes/<id>/parcours/<slug>/` | connecté | Sommaire : parties, étapes, ouvertes, accessibles, validées ; `?vue=eleve` (prof, admin) : comme ses élèves, et rien n'est enregistré (vaut aussi pour les étapes, les exercices et les tests) |
| `GET groupes/<id>/parcours/<slug>/etapes/<cle>/` | connecté | Lire une étape (403 avec `raison` : `premium` ou `pas_encore_ouverte`) |
| `POST groupes/<id>/parcours/<slug>/etapes/<cle>/valider/` | élève (ou admin élève de la classe) | Valider l'étape ; 409 `evaluation_a_faire` si son évaluation n'a jamais été passée |
| `POST groupes/<id>/parcours/<slug>/ouverture/` | prof du groupe, admin | Ouvrir (ou refermer avec `"ouvrir": false`) des étapes |
| `GET groupes/<id>/parcours/<slug>/progression/` | prof du groupe, admin | Tableau élèves × étapes validées |
| `GET groupes/<id>/parcours/<slug>/suivi/` | prof de la matière, admin | Lot 38 : grille élèves × étapes (état, notes des tests sur 20), moyennes tests et devoirs, maîtrise, courbe par élève, évolution de la classe sur 8 semaines, « en ce moment » (24 h) ; relue toutes les 15 s par la page |
| `GET public/parcours/<slug>/etapes/<cle>/` | public | Étapes de vitrine |
| `GET groupes/<id>/parcours/<slug>/evaluations/<cle>/` | qui lit l'étape | Présentation (sans les questions) et ses tentatives |
| `POST groupes/<id>/parcours/<slug>/evaluations/<cle>/tentatives/` | qui lit l'étape | Commencer, ou reprendre la tentative en cours |
| `GET tentatives/<id>/` | l'auteur | Reprendre, ou relire la correction (seulement une fois terminée) |
| `PUT tentatives/<id>/reponses/<question>/` | l'auteur | `{choix, temps_ms}` ; 409 après la fin ou l'échéance |
| `POST tentatives/<id>/terminer/` | l'auteur | `{temps}` ; renvoie la correction |
| `POST admin/contenus/import/` | admin, clé de déploiement | Importer un paquet (champ `paquet`) |
| `GET admin/contenus/parcours/` | admin | Catalogue et versions |
| `GET/DELETE admin/contenus/parcours/<slug>/` | admin | Lot 46 : ce que la suppression effacerait (`perdu`, `classes`, `titre_exige`) ; supprimer définitivement (`{confirmation: titre}` exigé s'il y a quelque chose à perdre) |
| `GET admin/contenus/versions/<id>/`, `.../etapes/<cle>/` | admin | Aperçu d'une version, brouillon compris |
| `GET/POST admin/videos/` | admin | Vidéos Bunny ; POST `{titre, parcours?}` → `envoi` (signature TUS à durée limitée) ; 503 si Bunny n'est pas configuré |
| `POST admin/videos/<id>/envoyee/`, `DELETE admin/videos/<id>/` | admin | Envoi fini (encodage suivi par Celery) ; supprimer (chez Bunny aussi) |
| `GET groupes/<id>/parcours/<slug>/videos/<bunny_id>/` | qui voit le parcours | `{url, titre, expire_le}` : lecteur Bunny avec jeton signé (4 h) ; 404 si pas prête ou hors périmètre |
| `GET admin/contenus/versions/<id>/evaluations/<cle>/` | admin | Aperçu d'une évaluation, bonnes réponses et explications comprises |
| `POST admin/contenus/versions/<id>/publier/` | admin | Publier (la précédente est archivée) |
| `POST admin/contenus/versions/<id>/relecture/` | admin | Lot 21 : commencer la relecture d'un brouillon (étape 3) ; `GET admin/contenus/versions/<id>/` donne aussi `changements` (étapes ajoutées, retirées, modifiées depuis la version publiée) |
| `GET admin/tableau/` | admin | Lot 21 : accueil de l'administration (comptes en attente, élèves actifs, parcours à relire, tâches de nuit) |
| `POST admin/groupes/<id>/parcours/`, `DELETE .../parcours/<slug>/` | admin | Rattacher, détacher un parcours |
| `GET/POST groupes/<id>/devoirs/` | prof du groupe, admin | Devoirs donnés (avec le suivi : rendus, à corriger) ; donner un travail `{type, titre, consigne, eleve?, parcours?, cle_etape?, cle_evaluation?, serie?, date_limite?, note_sur?, bareme?}` (`type` : etape, evaluation, libre, serie ; `bareme` : `[{intitule, points}]`, 30 lignes, somme ≤ `note_sur`) |
| `GET groupes/<id>/parcours/<slug>/evaluations/` | prof du groupe, admin | Évaluations d'un parcours, pour les donner en devoir |
| `GET/PATCH/DELETE devoirs/<id>/` | élève concerné (GET), prof | Le devoir ; pour le prof, l'état de chaque élève |
| `GET mes-devoirs/?groupe=<id>` | élève | Ses devoirs et leur statut (`a_faire`, `en_retard`, `rendu`, `fait`, `corrige`) |
| `POST devoirs/<id>/rendu/` | élève concerné | `{texte, envoyer}` ; refusé une fois la copie corrigée |
| `POST devoirs/<id>/rendu/photos/` | élève concerné | Photo de copie (JPEG, PNG ou WebP, 3 Mo, 8 au plus) |
| `GET/POST devoirs/<id>/eleves/<eleve>/` | prof | La copie ; corriger `{note, commentaire, correction, rendre}`, ou `{points_bareme: [..]}` si le devoir a un barème (note = somme) |
| `POST devoirs/<id>/eleves/<eleve>/photos/` | prof | Photo de correction (visible par l'élève une fois rendue) |
| `GET a-corriger/` | prof, admin | Toutes les copies rendues pas encore corrigées |
| `GET/DELETE photos/<id>/` | auteur, prof | Une photo (lue sur le disque, en flux ; `Cache-Control: private`) |
| `POST devoirs/<id>/commencer/` | élève concerné | Devoir chronométré (`duree_min`) : lance le chronomètre, le sujet apparaît |
| `POST devoirs/<id>/sujet/` | prof | Joindre le sujet (champ `fichier` : photo ou PDF, 5 Mo, 6 au plus) |
| `GET/DELETE pieces/<id>/` | prof ; élève concerné une fois le sujet découvert | Une pièce jointe du sujet |
| `GET mes-commentaires/` | prof | Ses commentaires de correction les plus fréquents |
| `GET carnet/?groupe=<id>` | élève | Son carnet d'erreurs (sans les bonnes réponses) |
| `POST carnet/<id>/repondre/` | élève | `{choix}` ; renvoie la correction ; révisions à 1, 3, 7 jours, maîtrisée après 3 réussites |
| `GET groupes/<id>/notes/csv/`, `.../notes/xlsx/` | prof du groupe, admin | Export des notes sur 20 (un devoir noté par colonne, moyenne) ; formules neutralisées ; noté au journal d'audit |
| `GET/PUT groupes/<id>/objectif/` | élève de la classe | Objectif de la semaine `{etapes}` (1 à 50) ; réponse `{semaine, etapes, faites, atteint}` |
| `GET/POST banque/?notion=&q=`, `GET banque/notions/` | prof (organisations où il enseigne), admin | Banque d'exercices par notion `{notion, titre, difficulte (1–3), enonce, corrige}` |
| `GET/PATCH/DELETE banque/<id>/` | prof de l'organisation (lecture), auteur ou admin (modification) | Un exercice ; « donner en devoir » passe par `groupes/<id>/devoirs/` (type libre) |
| `GET groupes/<id>/seance/` | élève de la classe | Séance du jour : devoirs, étapes suivantes, révisions dues |
| `GET groupes/<id>/suivi/` | prof de la classe, admin | Tableau de classe : une ligne par élève |
| `GET groupes/<id>/eleves/<eleve>/` | prof de la classe, admin | Fiche élève : travaux, évaluations, progression, contacts |
| `GET groupes/<id>/eleves/<eleve>/bilan/?jours=7` | prof de la classe, admin | Bilan pour le parent, prêt à envoyer : travaux, notes, puis chaque parcours de la classe travaillé pendant la période (leçons, tests, exercices, savoir-faire) |
| `POST admin/comptes/<id>/reinitialiser-mot-de-passe/` | admin | Nouveau mot de passe provisoire (affiché une fois), appareils déconnectés |
| `GET/POST groupes/<id>/parcours/<slug>/series/` | classe (GET), prof de la classe (POST) | Séries d'exercices du parcours ; déposer `titre`, `description`, `enonce` (PDF 10 Mo), `corrige?`, `corrige_publie_le?` |
| `PATCH/DELETE series/<id>/` | prof de la classe | Modifier, `publier_corrige: true`, supprimer (fichiers compris) |
| `GET series/<id>/enonce/` | classe | L'énoncé (PDF, après les droits) |
| `GET/POST series/<id>/corrige/` | classe une fois publié (GET), prof (POST) | Le corrigé ; 403 avant publication |
| `GET groupes/<id>/ressources/?parcours=&matiere=&type=` | classe | Lot 20 : documents de la bibliothèque visibles dans la classe (publiés, non masqués ; le prof de la matière voit aussi brouillons et masqués) |
| `GET ressources/<id>/enonce/`, `GET ressources/<id>/corrige/` | classe, auteur, profs de la matière | Le PDF après les droits ; corrigé : 403 avant publication |
| `GET bibliotheque/` | prof, admin | Ses matières, leurs classes et chapitres, nombre de documents |
| `GET/POST bibliotheque/ressources/?matiere=&parcours=` | prof de la matière, admin | Lister ; déposer (multipart : `matiere`, `parcours?`, `type`, `titre`, `examen?`, `annee?`, `enonce`, `corrige?`, `publier`, `corrige_maintenant`, `corrige_publie_le?`) |
| `PATCH/DELETE bibliotheque/ressources/<id>/` | auteur, admin ; `masquer_pour` : prof de la matière dans la classe | Modifier, publier, publier le corrigé, masquer/afficher pour une classe, supprimer |
| `GET groupes/<id>/parcours/<slug>/evaluations-chapitre/` | classe | Évaluations du parcours, tentatives et meilleur résultat du compte |
| `GET tableau-eleve/?groupe=<id>` | élève de la classe | Tableau de bord : indicateurs, travail, notes, chapitres, points faibles |
| `GET groupes/<id>/tableau-prof/` | prof de la classe, admin | Tableau de bord prof : copies, résultats, questions ratées, élèves à suivre |
| `GET suivi-eleves/?groupe=&parcours=&jours=` | prof, admin | Lot 47 : tous les élèves de ses classes (activité, avancement, travail de la période, moyenne, tendance), ceux qui décrochent en premier |
| `GET suivi-eleves/<id>/?parcours=&jours=` | prof de l'élève, admin | Lot 47 : le journal d'un élève (leçons, tests, exercices, devoirs, questions) et la courbe de ses notes |
| `GET aujourdhui/` | prof, admin | Vue « Aujourd'hui » : copies par classe, questions d'élèves, élèves décrochés |
| `GET/POST/PATCH groupes/<id>/direct/` | classe (GET ; présence de l'élève avec `?etape=`), prof (POST `{parcours, cle_etape}`, PATCH `{cle_etape?, mode?, terminer?}`) | Séance en direct (interrogation toutes les 2 à 3 s) |
| `POST groupes/<id>/direct/questions/` | prof | Question éclair `{enonce, choix[2..6], bonne?}` |
| `PATCH direct/questions/<id>/` | prof | `{montrer_correction}` |
| `POST direct/questions/<id>/reponse/` | élève | `{choix}` ; 409 une fois close ; jamais la bonne réponse avant la correction |
| `GET devoirs/<id>/eleves/<eleve>/ia/` | prof de la classe | Aide à la correction par IA (éteinte par défaut) : possible ou non, raison, dernière proposition |
| `POST devoirs/<id>/eleves/<eleve>/ia/proposer/` | prof de la classe ; 503 si éteinte, 409 sans accord, sans barème ou au plafond du jour | Proposition `{points, commentaire, erreurs, illisible}` ; n'écrit rien dans la copie |
| `GET, POST, DELETE admin/eleves/<id>/accord-ia/` | admin | Noter ou retirer l'accord (des parents) ; le retrait efface les propositions gardées |
| `GET groupes/<id>/parcours/<slug>/etapes/<cle>/exercices/` | classe (étape accessible) | Lot 26 : exercices de l'étape ; la correction seulement pour ceux déjà faits |
| `POST groupes/<id>/parcours/<slug>/exercices/<cle>/reponse/` | classe | Répondre `{choix}`, `{nombre}`, `{fait: true}` `{reussie}` ou, pour un programme, `{reussie, code, essais}` (+ `indices_vus`) → correction ; prof ou admin qui n'est pas élève de la classe : essai sans trace |
| `POST groupes/<id>/parcours/<slug>/exercices/<cle>/indice/` | classe | L'indice `{numero}` |
| `POST groupes/<id>/parcours/<slug>/exercices/<cle>/auto-evaluation/` | élève | Rédaction : `{niveau: tout, partie, rien}`, une fois par essai |
| `GET groupes/<id>/exercices-a-revoir/` | classe | Exercices à refaire aujourd'hui (1, 3, 7, 30 jours) |
| `GET groupes/<id>/parcours/<slug>/diagnostic/` | classe | Lot 28 : après le test d'entrée, savoir-faire à reprendre et étapes qui les travaillent |
| `GET groupes/<id>/parcours/<slug>/maitrise/` | classe | Lot 27 : « ce que je sais faire », un état par savoir-faire (5 dernières réponses) |
| `GET groupes/<id>/parcours/<slug>/maitrise-classe/` | prof de la matière (404 sinon) | Lot 27 : par savoir-faire, élèves dans chaque état et réussite |
| `GET admin/contenus/versions/<id>/couverture/` | admin | Lot 27 : par partie, étapes, vidéos, graphiques, exercices, évaluations ; savoir-faire sans exercice |
| `POST groupes/<id>/parcours/<slug>/etapes/<cle>/je-ne-comprends-pas/` | élève (étape accessible), 10/h | « Je ne comprends pas » `{texte?}` |
| `GET groupes/<id>/questions-eleves/`, `PATCH questions-eleves/<id>/` | prof de la classe | Questions ouvertes ; `{resolue}` |
| `GET/POST groupes/<id>/parcours/<slug>/etapes/<cle>/questions/` | élève (étape accessible), 20/h | Lot 50. GET : les parties de la leçon (`reperes`), mes questions dessus, l'état du hibou. POST (multipart) `{texte?, repere, vers: prof ou hibou, photos (3 au plus), vocal, duree}` ; `repere` est un numéro, le passage est relu par le serveur |
| `GET groupes/<id>/mes-questions/` | élève | L'historique ; `?compte=1` : `{total, non_lues}` |
| `GET questions/?etat=attente, toutes ou hibou` | prof de la matière, admin | Les questions reçues |
| `GET/PATCH questions/<id>/` | l'élève qui l'a posée ; le prof avec `?comme=prof` | La conversation. Élève : `{comprise}`, `{transmettre}`. Prof : `{classee}`, `{message, fausse}` (signaler une réponse du hibou) |
| `POST questions/<id>/messages/` | les mêmes ; 40/h pour l'élève | Un message (texte, photos, vocal) |
| `POST questions/<id>/relancer/` | l'élève | Redemander au hibou après une panne |
| `GET pieces-question/<id>/` | les mêmes | Une photo ou un vocal (réponse par morceaux, `Range`, pour l'iPhone) |
| `GET/POST/DELETE admin/eleves/<id>/accord-hibou/` | admin | Lot 51 : l'accord pour poser ses questions à l'IA |
| `GET mes-rappels/`, `POST mes-rappels/<id>/lu/` | connecté (les siens) | Rappels préparés chaque matin (devoir à rendre dans les 24 h, révisions du jour) |
| `GET sante/` | public (sans cookie) | État : `{etat, base, cache, disque}`, 503 si une partie est en erreur (moniteur de disponibilité) |
| `POST erreurs-client/` | public, 20/h | Erreur JavaScript du navigateur `{message, source?, ligne?, page?}` (adresse sans paramètres) ; 204 |

Valeurs de `destination` : `admin`, `attente`, `changer_mot_de_passe`, `prof`,
`groupe` (avec `groupe`), `choix_groupe` (avec `groupes`), `aucun_groupe`.

## Organisation du code

```
backend/
  config/          réglages (variables d'environnement), URL
  comptes/         Utilisateur, appareils, journal d'audit, inscription, connexion, validation
  organisations/   Organisation, AnneeScolaire, Groupe, Inscription ; acces.py = le périmètre de chaque compte
  contenus/        Parcours, versions, parties, étapes, rattachements ; paquet.py = validation des paquets
  progression/     Progression par élève et par étape
  evaluations/     Évaluations et questions (format 2), tentatives et réponses ; tentatives.py = les règles
  devoirs/         Devoirs (chronométrés ou non, sujet joint), rendus (texte + photos), corrections ; regles.py = qui voit quoi ;
                   stockage.py = dossier privé, fichiers.py = écrire / servir / effacer, metadonnees.py = photos sans EXIF
  suivi/           Séance du jour, tableau de classe, fiche élève, bilan parent (calculés, rien de stocké)
frontend/
  src/api/         client (cookie de session + jeton CSRF) et types des réponses
  src/pages/       Entree (connexion, inscription…), Eleve, Prof, Admin
  src/lecteur/     rendu d'une étape : KaTeX, moteurs de graphiques, évaluations à barème, DOMPurify ;
                   composants.ts = registre data-composant → monter(), services branchés sur l'API
  src/partages/    composants partagés avec le moteur (copie surveillée) : JavaScript sans dépendance
  src/style/       cahier.css, repris des parcours d'origine ; blocs.css, les blocs des fragments du moteur
  e2e/             scénarios de bout en bout dans Chrome (scenario, evaluation, devoirs, v1)
  Caddyfile        service de l'application et relais vers l'API, en-têtes de sécurité
```

Importer un parcours à la main (le paquet vient du moteur : `moteur paquet --dossier plateforme/<slug>` dans le
dépôt du parcours) :

```bash
cd backend && python manage.py importer_paquet chemin/<slug>.zip --publier
```

`organisations/acces.py` est le seul endroit qui décide de ce qu'un compte peut voir :
toute nouvelle vue doit partir de `groupes_visibles` ou `groupes_enseignes`. Pour les contenus,
`contenus/acces.py` ajoute les règles d'ouverture et de niveau d'accès.
