# Les gestes d'Alseny après la V1

Ce que le code ne peut pas faire seul : comptes, réglages sur le serveur, étiquettes, invitations. Chaque ligne dit ce
qu'on doit voir. Les secrets (DSN, clés) ne s'écrivent **jamais** ici ni dans le dépôt : ils vont dans le `.env` du
serveur (600) ou dans les secrets GitHub. Détails des commandes : `deploiement/README.md` (sections 9 à 13).

| # | Geste | Ce qu'on doit voir | État (09/12/2026) |
| --- | --- | --- | --- |
| 1 | Étiquettes du moteur v0.4.0, v0.5.0, v0.6.0 | `git --no-pager log -1 --oneline v0.6.0` → `fdd06b6 Lot 8 (M5)…` | fait |
| 2 | `sudo bash deploiement/serveur/verifier_serveur.sh` | « Tout est bon. » (worker et beat en marche depuis le correctif du 08/12) | à refaire une fois |
| 3 | `sudo bash deploiement/serveur/08_mises_a_jour.sh` | « Mises à jour de sécurité automatiques en service » | fait |
| 4 | Sentry : `SENTRY_DSN` dans `.env`, `docker compose up -d api worker beat` | « Essai MathNexus » dans Issues | fait |
| 5 | UptimeRobot : moniteur Keyword sur `/api/sante/`, mot-clé `"etat":"ok"` | moniteur « Up » ; supprimer les moniteurs créés automatiquement | fait (à affiner) |
| 6 | Remplacer l'applicationKey B2 | sauvegarde de la nuit réussie dans `verifier_serveur.sh` | fait |
| 7 | Double authentification (section 13), puis `TOTP_OBLIGATOIRE=1` | écran « Code de vérification » à la connexion | reporté |
| 8 | Envoi automatique des parcours : empreinte `CLE_DEPLOIEMENT_SHA256` dans `.env`, secret `MATHNEXUS_CLE_DEPLOIEMENT` dans les 4 dépôts de parcours | tâche « Plateforme » : « Nouvelle version en brouillon » | à faire |
| 9 | Historique de la prépa : réactiver Supabase, exporter le CSV, `importer_historique_prepa` à blanc puis `--appliquer` (section 10) | même nombre de lignes à blanc et appliqué | à faire |
| 10 | Pilote : compte de l'élève prépa, code de la Terminale S2 par WhatsApp, fiche `/guide` | élèves inscrits dans leur classe | à faire |
| 11 | PR Dependabot #20 à #29 | à relire dans une conversation dev-app (plusieurs sont majeures) : ne pas fusionner seul | à faire |
| 12 | Ménage : branches fusionnées sur GitHub, ancienne PR #10, `~/.mathnexus-bascule/avant-copie-…` sur le serveur | — | à faire |
| 13 | `sudo bash deploiement/serveur/bascule.sh essai-v1` | scénario V1 réussi sur le domaine | à faire |
| 14 | Bunny Stream (section 12) : compte, bibliothèque, puis `09_bunny.sh` sur le serveur | vidéo « Prête » dans la page Vidéos | à faire (décidé le 30/12) |
| 15 | MiKTeX sur le PC, `moteur pdf --dossier plateforme\<slug>` | `_pdf\<slug>.pdf` | facultatif |
| 16 | Profs : Administration › Profs → créer un compte ou un code d'invitation `PROF-…` (classe + matière) | le prof voit ses classes et ses matières | à faire (quand un prof arrive) |
| 17 | Bibliothèque : Mes classes › Bibliothèque → déposer les premières séries et fiches en PDF, les sujets d'examen | les élèves les voient dans le chapitre et dans « Examens et concours » | à faire |
| 18 | **Avant d'inviter les élèves** : double authentification de l'admin (geste 7). Depuis le lot 25, ce compte modifie, supprime et redonne les mots de passe de mineurs | écran « Code de vérification » à la connexion | **reporté par Alseny pendant la phase de test** (30/12) ; à faire avant l'ouverture au public. D'ici là, son seul mot de passe protège les comptes : long et unique |
| 19 | Moteur : recopier `backend/contenus/paquet.py` (format 4) dans `mathnexus-moteur` et lui apprendre à écrire `exercices/`, `graphiques/`, `constructions/` — une conversation du projet dev-app, dépôt du moteur | tâche `contrat` du moteur verte ; `moteur paquet` produit un format 4 | à faire (lot suivant) |
| 20 | Essayer le format 4 : `python manage.py paquet_exemple --format4 ex4.zip`, puis Administration › Parcours › importer, publier, rattacher à une classe d'essai | exercices avec réponse avant correction, graphique à curseur, atelier de géométrie | à faire |
| 21 | Contenu (projet « TS2 · Maths ») : carte du bac S2 2015–2026 par savoir-faire, puis la partie « Domaine de définition » au gabarit du format 4 | la page « Ce que contient cette version » ne signale aucun savoir-faire sans exercice | à faire |
| 22 | Pilote : quatre semaines avec la Terminale S2 ; regarder cinq élèves utiliser l'application sans les aider | la majorité fait sa séance 4 jours sur 7 | à faire |
| 23 | Aide à la correction par IA (éteinte) : choisir le fournisseur et le modèle, faire signer l'accord aux parents, noter l'accord dans Administration › Élèves, essayer sur 10 vraies copies, puis `IA_ACTIVE=1`, `IA_CLE`, `IA_MODELE` dans le `.env` du serveur | bloc « Proposition de correction (IA) » sur une copie rendue d'un devoir à barème | quand tu le décides |
| 24 | Avant l'ouverture au public : téléphone vérifié à l'inscription, mot de passe en libre-service, formalités CDP, pré-production, regard de sécurité extérieur | — | plus tard |
| 25 | Le hibou (IA, éteint, lot 51) : claude.ai › Settings › Billing › « API credits » › « Link organization » (crédits compris dans l'abonnement Max), créer une clé sur platform.claude.com, puis sur le serveur `bash deploiement/serveur/10_hibou.sh` (sans sudo) ; poser d'abord une trentaine de vraies questions depuis « Mes études » (l'admin n'a pas besoin d'accord) ; ensuite seulement, accord écrit des parents (message WhatsApp préparé le 31/12), noté dans Administration › Élèves ; demander à la CDP la procédure pour un envoi de données hors du Sénégal | bouton « Demander au hibou (IA) » dans une leçon ; les élèves sans accord ne peuvent écrire qu'au prof | quand tu le décides |
| 26 | Vocaux (lot 50) : en envoyer un depuis ton iPhone et un depuis un Android, écouter chacun sur l'autre appareil | les deux s'enregistrent et se lisent | à faire |
