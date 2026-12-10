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
| 14 | Bunny Stream (section 12) | vidéo « Prête » dans la page Vidéos | quand le compte existera |
| 15 | MiKTeX sur le PC, `moteur pdf --dossier plateforme\<slug>` | `_pdf\<slug>.pdf` | facultatif |
| 16 | Profs : Administration › Profs → créer un compte ou un code d'invitation `PROF-…` (classe + matière) | le prof voit ses classes et ses matières | à faire (quand un prof arrive) |
| 17 | Bibliothèque : Espace prof › Bibliothèque → déposer les premières séries et fiches en PDF, les sujets d'examen | les élèves les voient dans le chapitre et dans « Examens et concours » | à faire |
