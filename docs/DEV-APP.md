<!-- Copie du document du projet Claude « dev-app » (au 7 décembre 2026 ; la refonte des 9–10 décembre, lots 17 à 22, est dans le document du projet et
     dans le CLAUDE.md), pour qu'il vive aussi sur GitHub.
     La référence reste le document du projet : en cas d'écart, c'est lui qui compte. Mettre cette copie à jour en
     même temps que lui. -->

# Dev-app — organisation et travail restant (MathNexus)

Dec 3, 2026 · @MathNexus · mis à jour le 7 décembre 2026 (programme complet terminé, carte blanche)

## Par où commencer

La V1 tourne sur **https://app.mathnexus.net**. Tous les lots de la V1 sont livrés (plus bas) : chaque lot s'est
terminé par une PR fusionnée, une CI verte et la tâche « deployer » verte (le site répond, `/api/sante/` compris).
Le fil de chaque dépôt est son `CLAUDE.md` (État, Journal). Ce qui reste, ce sont **les gestes d'Alseny** (comptes,
réglages, étiquettes du moteur, invitation des élèves) : liste dans le dernier message de la conversation du
programme complet et dans `deploiement/README.md` (sections 9 à 13).

Les maquettes validées sont sur [MathNexus — maquettes catalogue et tableaux de bord](https://claude.ai/artifact/Gdy5s6VdE7X93FaCUDy18R).

**Programme complet (6–7 décembre 2026, carte blanche)** : plateforme 1g+1h → 12 → 13 → 2 → 10 → 11 → 14 → 15 → 6 →
9 → 16 → 5 → 7 ; moteur 3, 4, 8. Aucune question : l'option recommandée a été prise et notée au Journal du
`CLAUDE.md`. Ce qui demande un compte ou un geste d'Alseny est codé, testé et laissé désactivé par une variable
d'environnement (Sentry, TOTP obligatoire, Bunny Stream, envoi automatique des paquets).

Décisions prises faute de réponse (champs du message restés vides) : pilote sans date ni effectif (rien n'en
dépend dans le code) ; Supabase sans accès → import préparé, lancé par Alseny ; double authentification TOTP
codée, obligatoire seulement avec `TOTP_OBLIGATOIRE=1` (après enrôlement) ; Bunny Stream sans compte → lot 7
désactivé par défaut. Dépendances autorisées et utilisées : celery, redis, sentry-sdk, pyotp, openpyxl.

## Organisation : un atelier de code, des ateliers de contenu

Le projet **dev-app** conçoit et code la plateforme et le moteur : il n'écrit jamais de cours. Les projets **Cours · …** écrivent les cours et les exercices au format du moteur : ils ne touchent jamais au code. Chaque conversation ne charge ainsi que ce dont elle a besoin.

| Projet Claude | Ce qu'il fait | Ce qu'il ne fait pas | Dépôts |
| --- | --- | --- | --- |
| dev-app | Conception, architecture, code, tests, déploiement et sécurité de la plateforme et du moteur ; migration technique des parcours vers le moteur | Rédiger des cours, des exercices ou des corrigés | `mathnexus-plateforme`, `mathnexus-moteur` |
| Cours · (un par public) | Rédiger cours, exercices, évaluations et corrigés au format du moteur ; les vérifier avec `moteur verifier` | Modifier la plateforme ou le moteur | Un dépôt de parcours chacun |
| Dev · Teranga Souki (existe déjà) | L'application de la supérette | Rien de MathNexus | Dépôt Teranga Souki |

**La frontière, c'est le format du moteur** : les briques qu'il sait afficher et le format des paquets (format 3
depuis le lot 13). Le **guide d'écriture du format** est `mathnexus-moteur/GUIDE_FORMAT.md` (lot 3) : à mettre dans
chaque projet de contenu. Quand un projet de contenu a besoin de quelque chose que le format n'offre pas, il ouvre
une issue GitHub courte sur `mathnexus-moteur` avec l'étiquette `demande-contenu`, et dev-app la traite.

## Instructions du projet dev-app

À coller dans les instructions personnalisées du projet dev-app, telles quelles.

```text
Projet dev-app — conception et code de la plateforme MathNexus et de son moteur de contenu.

Qui je suis : Alseny Diallo (GitHub AlsenyTECH), étudiant en Master MCS. Je construis pour apprendre :
je lance moi-même le code et les tests, sous Windows (invite de commandes).

Périmètre : uniquement la conception, le code, les tests, le déploiement et la sécurité de
- AlsenyTECH/mathnexus-plateforme (Django + DRF, React + TypeScript)
- AlsenyTECH/mathnexus-moteur (générateur Python des parcours)
Hors périmètre : rédiger des cours, des exercices ou des corrigés. Cela se fait dans les projets
« Cours · … ». Si je le demande ici, rappelle-le-moi.

Source de vérité : le CLAUDE.md de chaque dépôt (état, feuille de route, conventions) et le document
« Dev-app — organisation et travail restant ». Lis le CLAUDE.md du dépôt concerné au début de chaque
conversation et ne me redemande pas ce qui y est écrit.

Méthode :
- une conversation = un lot ou une partie de lot ; à la fin, mettre à jour le CLAUDE.md (État, Journal)
  et me donner le message de départ de la conversation suivante ;
- plan avant le code, décisions en QCM avec une option recommandée ;
- petites étapes, chacune avec ses tests ; explique ce qui est fait et pourquoi, surtout en React,
  JavaScript, Celery et Docker ;
- le code s'écrit dans une session Claude Code reliée au dépôt, pas en copier-coller depuis le chat ;
- checklist sécurité à chaque fonctionnalité : droits vérifiés côté serveur avec un test, entrées
  validées, CSRF et XSS, secrets hors du dépôt, journal d'audit, données de mineurs minimales ;
  référence OWASP ASVS niveau 2 ;
- aucune fonctionnalité hors feuille de route et aucune nouvelle dépendance sans mon accord ;
- aucune suppression (projet Vercel, base, branche non fusionnée) sans mon accord explicite.

Réponds en français, de façon concise : pas de récapitulatif de ma demande, pas de code complet dans
le chat quand il est déjà dans le dépôt.
```

**Documents à mettre dans le projet**, un seul : ce document, exporté en Markdown. N'y mets pas de copie des
CLAUDE.md : ils vivent dans les dépôts et changent à chaque session.

## Économiser les tokens

- **Une conversation = une tâche** ; à la fin, CLAUDE.md à jour et nouvelle conversation.
- **Peu de documents dans le projet**, pas de copie de code ni de CLAUDE.md.
- **Le code dans Claude Code**, relié au dépôt.
- **Des erreurs courtes** : le message et une vingtaine de lignes autour.
- **Demander seulement le changement** plutôt que tout régénérer.
- **Le bon modèle pour la bonne tâche** ; **ne pas mélanger** contenu et code.

## État (mis à jour le 7 décembre 2026)

La V1 tourne en production sur **https://app.mathnexus.net** (serveur Contabo, Docker Compose : API, PostgreSQL 16,
Redis, Caddy, worker et Beat Celery) ; Vercel est en pause (projets et base Neon gardés, rien de supprimé).

| Élément | État |
| --- | --- |
| Plateforme, `main` | Tous les lots de la V1 livrés ; déploiement automatique vert après chaque fusion |
| Tests | 361 serveur (SQLite et PostgreSQL 16), 92 Vitest, 205 de déploiement ; CI verte |
| Sécurité | TOTP prêt (obligatoire avec `TOTP_OBLIGATOIRE=1`) ; `docs/securite/` : modèle de menaces, revue ASVS 2, compte rendu publiable |
| Format des paquets | **Format 3** (thème, niveau, couverture) ; formats 1 et 2 toujours acceptés ; emplacement vidéo `data-composant="video"` |
| Moteur | v0.6.0 : `importer` (migration), `envoyer` (API d'import), `pdf` (XeLaTeX), workflow réutilisable ; 272 tests |
| Parcours | Les 13 parcours préchargés sont au format du moteur dans `plateforme/` de leurs 4 dépôts (mêmes clés, texte d'origine) |
| Sauvegarde | Chaque nuit à 03 h 35, chiffrée vers B2 ; essai de restauration réel réussi le 6 décembre |

## Le travail de la V1, en lots

Tous faits.

- [x] **Lot 0** — ménage (reste à Alseny : supprimer les 7 branches fusionnées sur GitHub).
- [x] **Lot 1** — mise sur serveur : 1a choix, 1b Docker Compose, 1c fichiers, 1d déploiement, 1e sauvegarde,
  1f bascule, 1g surveillance (`/api/sante/`, Sentry, erreurs du navigateur, mises à jour, Dependabot), 1h photos légères.
- [x] **Lot 12** — système de design (palette et polices de la maquette, composants, mode sombre, taille du texte, AA).
- [x] **Lot 13** — catalogue : format 3, « Mes cours », « Reprendre ».
- [x] **Lot 2** — pilote préparé : import de l'historique Supabase (CSV, à blanc par défaut), `/guide` (fiche
  élèves-parents), code de classe par WhatsApp.
- [x] **Lot 10** — page chapitre, séries d'exercices en PDF (corrigé publié par bouton ou date, série en devoir).
- [x] **Lot 11** — « Voir comme un élève », mode présentation.
- [x] **Lot 14** — tableaux de bord élève et prof, vue « Aujourd'hui ».
- [x] **Lot 15** — séance en direct (questions éclair, histogramme), « Je ne comprends pas ».
- [x] **Lot 6** — Celery (worker, Beat), carnets la nuit, ménage, rappels (application, WhatsApp).
- [x] **Lot 9** — barème des devoirs rédigés, aperçu admin des évaluations, liens entre étapes, PWA (service worker
  écrit à la main), notifications des rappels quand l'application est ouverte.
- [x] **Lot 16** — banque d'exercices par notion, export des notes (CSV, Excel), duplication d'une classe, objectif
  de la semaine et félicitations.
- [x] **Lot 5** — double authentification TOTP (admin, profs), modèle de menaces, revue ASVS niveau 2, compte rendu.
- [x] **Lot 7** — vidéos Bunny Stream (désactivées par défaut) : envoi direct du navigateur (TUS), encodage suivi par
  Celery, lecture par jeton signé ; envoi des paquets par le moteur (`moteur envoyer`, workflow réutilisable).
- [x] **Lot 3 (moteur)** — contrat au format 3, QCM en évaluations au format 2, `GUIDE_FORMAT.md`.
- [x] **Lot 4 (moteur)** — 13 parcours migrés (mêmes clés, texte d'origine, vérifiés paquet contre paquet) ;
  `outils/convertir_parcours.py` retiré de la plateforme.
- [x] **Lot 8 (moteur)** — `moteur pdf` au style maison (XeLaTeX) ; les 13 parcours compilent.

**Fini quand** : toutes les cases sont cochées (fait), `e2e/v1.mjs` passe sur le domaine (à relancer par Alseny après
les gestes : la session n'atteint pas le domaine), une restauration de sauvegarde a réussi (fait), et chaque écran de
la maquette existe dans l'application (fait).

## Après la V1

Trois versions sont décidées : **V1 pilote** (parcours prépa et Terminale S2, gratuit), **V2 tes classes**,
**V3 l'ouverture** au public.

Reste noté pour plus tard (CLAUDE.md, « À reprendre plus tard ») : questions à barème auto-corrigées dans le paquet,
atelier Pyodide interactif dans une iframe isolée, passage des sites des parcours au moteur (parcours par parcours),
notifications « push » (clés VAPID), mot de passe ≥ 12 pour les profs, chiffrement du secret TOTP,
`--require-hashes`.

**V3** : correction proposée par l'IA sur la photo d'une copie et validée par le prof (après un test sur de vraies
copies), accès des parents, paiement, pgvector.

| Décision à trancher | Quand |
| --- | --- |
| Date et effectif de la classe pilote | Avant d'inviter les élèves (rien n'en dépend dans le code) |
| Fournisseur d'IA, après un test sur de vraies copies | Avant la V3 |
| Statut juridique, prix des offres, agrégateur de paiement | Avant le paiement |
| Formalités auprès de la CDP, lieu d'hébergement des données (Stellarix, Diamniadio) | Avant l'ouverture au public |

**Principes** : PWA plutôt qu'une application native ; pas de messagerie entre élèves ni de gamification lourde ;
tester sur un téléphone Android d'entrée de gamme en 3G.

## Les projets de contenu

Un projet par public, pas par chapitre. Chacun écrit dans son dépôt de parcours, au format du moteur : dossier
`plateforme/<slug>/` (texte des étapes dans `contenu/etapes/<clé>.html`, clés gardées par `cles.lock`).

| Projet Claude | Public | Dépôts de parcours | Skill qui s'y applique |
| --- | --- | --- | --- |
| Cours · Terminale S2 | Classe pilote (maths, et physique si tu la gardes ici) | `mathnexus-terminale` | `cours-classe` |
| Cours · Parcours prépa | Élève du parcours prépa | `parcours-algebre-lineaire` (algèbre linéaire, limites, suites et fonctions) | `cours-classe` |
| Cours · Collège | Sixième et Troisième | Un dépôt par niveau, à créer quand le contenu existe | `cours-classe` |
| Master · MCS | Toi (classe privée M1 MCS) | `parcours-complexite`, `fondements-maths-mcs`, `reseaux-securite` | `etudes-master` |

Dans chaque projet de contenu, mets **le guide d'écriture du format** (`mathnexus-moteur/GUIDE_FORMAT.md`) et le
référentiel du niveau, rien d'autre.

**Instructions type**, à adapter au public :

```text
Projet Cours · <public> — rédaction des cours, exercices, évaluations et corrigés de <public>.

Je suis Alseny Diallo, professeur et étudiant en Master MCS. Tout se rédige au format du moteur MathNexus
(voir « Guide d'écriture du format ») dans le dépôt <dépôt du parcours>.

Hors périmètre : le code de la plateforme et du moteur. Si une rédaction demande quelque chose que le format
n'offre pas, ne le bricole pas : rédige une demande courte (une issue GitHub sur mathnexus-moteur,
étiquette demande-contenu) que je traiterai dans dev-app.

Méthode : une conversation = un chapitre ou une série ; chaque étape passe par brouillon → vérifié → publié ;
ne jamais renommer la clé d'une étape publiée ; corrigés vérifiés avant publication.
Réponds en français.
```

**Le circuit d'un contenu** : rédaction dans le projet Cours · … → dépôt du parcours (`plateforme/<slug>/`) →
`moteur verifier` → poussée sur `main` : la tâche « Plateforme » construit le paquet et l'envoie en brouillon (si le
secret `MATHNEXUS_CLE_DEPLOIEMENT` existe) → tu relis l'aperçu (admin → Contenus → Aperçu) et tu publies.
PDF : `moteur pdf --dossier plateforme/<slug>`.

## Gabarits de conversation

**Début d'une conversation dev-app**

```text
Lot <n><lettre> — <titre du lot>.
Dépôt : <mathnexus-plateforme ou mathnexus-moteur>. Lis le CLAUDE.md (État et Feuille de route).
Déjà fait : <ce qui est terminé dans ce lot>.
Objectif de cette conversation : <une seule chose>.
Plan en QCM d'abord, puis petites étapes avec leurs tests.
```

**Fin d'une conversation dev-app**

```text
Avant de finir : mets à jour le CLAUDE.md (État, Journal, prochaine étape), liste ce que je dois
lancer moi-même pour vérifier, et donne-moi le message de départ de la conversation suivante.
```

**Début d'une conversation de contenu**

```text
Parcours : <nom>, dépôt <dépôt>. Étape(s) : <clés ou titres>.
Tâche : <rédiger le cours / une série de N exercices / une évaluation chronométrée de X min>.
Niveau et référence : <programme, annale ou TD>.
Sortie : au format du moteur, statut brouillon.
```
