# Dev-app — organisation et travail restant (MathNexus)

Dec 3, 2026 · @MathNexus · mis à jour le 21 décembre 2026 (refonte visuelle, lots 31 à 35 ; plan du 16 décembre : lots 26 à 30, format 4 des paquets ;
avant : refonte, lots 17 à 22 ; lots 23 à 25)

**Plan du 16 décembre 2026.** Après l'analyse d'expert (document « Analyse d'expert — pédagogie, plateforme, sécurité »
du projet Claude), cinq lots ont été livrés et sont en production (PR #67 et #68) : exercices avec réponse avant
correction et graphiques décrits dans le contenu (**format 4**), séance du jour en premier écran et maîtrise par
savoir-faire, rattrapage après une évaluation sous le seuil, atelier de géométrie, aide à la correction par IA
**éteinte**. Le moteur écrit le format 4 depuis sa v0.7.0. Prochaines étapes : double authentification de l'admin,
carte du bac et partie étalon dans le projet de contenu, pilote de quatre semaines (`docs/GESTES.md`, 18 à 24).

## Par où commencer

La V1 tourne sur **https://app.mathnexus.net**. Tous les lots de la V1 sont livrés, puis la **refonte de
l'interface** (lots 17 à 22, 9–10 décembre) : chaque lot s'est terminé par une PR fusionnée, une CI verte et la tâche
« deployer » verte (le site répond, `/api/sante/` compris). Le 10 décembre au soir : **revue des PR Dependabot**
(Django 5.2 LTS, Node 24 LTS) et **lot 23** (logo MathNexus redessiné, connexion et inscription avec la constellation
des sciences, PR #52), puis **lot 24** (sessions selon le rôle, invitation en étant connecté, niveaux de classe,
recherche des parcours, formules de physique, PR #53) et, le 11, **lot 25** (Administration › Élèves, « Mot de passe
oublié ? », PR #54) : tout est fusionné et en production. Le fil de chaque dépôt est son `CLAUDE.md` (État, Journal). Ce qui reste, ce sont **les gestes
d'Alseny** (comptes, réglages, étiquettes du moteur, invitation des profs et des élèves) : `docs/GESTES.md` et
`deploiement/README.md` (sections 9 à 13).

Les maquettes validées sont sur [MathNexus — maquettes catalogue et tableaux de bord](https://claude.ai/artifact/Gdy5s6VdE7X93FaCUDy18R)
(page « Refonte (lot 17) »).

**Programme complet (6–7 décembre 2026, carte blanche)** : plateforme 1g+1h → 12 → 13 → 2 → 10 → 11 → 14 → 15 → 6 →
9 → 16 → 5 → 7 ; moteur 3, 4, 8. Aucune question : l'option recommandée a été prise et notée au Journal du
`CLAUDE.md`. Ce qui demande un compte ou un geste d'Alseny est codé, testé et laissé désactivé par une variable
d'environnement (Sentry, TOTP obligatoire, Bunny Stream, envoi automatique des paquets).

**Refonte (9–10 décembre 2026)** : maquette validée en QCM (barre latérale + onglets en bas sur téléphone, espace
« Mes études » séparé, documents PDF par chapitre visibles dans toutes les classes, maquette d'abord), puis code en
carte blanche après les remarques d'Alseny (barre latérale fixe, plus de quadrillé, des images à la place des formules,
formules en vraie écriture mathématique, profs affectés à une matière dans une classe, un seul admin).

Décisions prises faute de réponse (champs du message restés vides) : pilote sans date ni effectif (rien n'en
dépend dans le code) ; Supabase sans accès → import préparé, lancé par Alseny ; double authentification TOTP
codée, obligatoire seulement avec `TOTP_OBLIGATOIRE=1` (après enrôlement) ; Bunny Stream sans compte → lot 7
désactivé par défaut. Dépendances autorisées et utilisées : celery, redis, sentry-sdk, pyotp, openpyxl (et packaging,
demandée par kombu).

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

## État (mis à jour le 21 décembre 2026)

La V1 tourne en production sur **https://app.mathnexus.net** (serveur Contabo, Docker Compose : API, PostgreSQL 16,
Redis, Caddy, worker et Beat Celery) ; Vercel est en pause (projets et base Neon gardés, rien de supprimé).

| Élément | État |
| --- | --- |
| Plateforme, `main` | Tous les lots de la V1, de la refonte et les lots 23 à 30 livrés, dépendances à jour ; déploiement automatique vert après chaque fusion |
| Tests | 509 serveur (SQLite et PostgreSQL 16), 268 Vitest (dont toutes les formules des parcours passées dans KaTeX), tests de déploiement ; CI verte |
| Dépendances | Django 5.2 LTS + DRF 3.18, Python 3.13, Node 24 LTS ; Dependabot ne propose plus les montées de Python et de Node (faites à la main) |
| Interface | Coquille à barre latérale fixe et onglets du téléphone, illustrations SVG par chapitre, accueils élève, prof et admin, bibliothèque, publication en 4 étapes, gestion des comptes élèves ; logo MathNexus en SVG ; connexion et inscription avec la constellation des sciences ; refonte visuelle du 21 décembre (thème du jour et du soir, 4 tailles d'écran, hibou réel en grand, ciel animé) |
| Sécurité | Sessions selon le rôle (admin et profs : 30 min sans activité, 12 h au plus ; élèves : 7 j, 30 j) et « Déconnecter mes autres appareils » ; TOTP prêt (obligatoire avec `TOTP_OBLIGATOIRE=1`) ; profs limités à leurs matières ; `docs/securite/` : modèle de menaces, revue ASVS 2, compte rendu publiable |
| Format des paquets | **Format 4** (exercices, graphiques, constructions, savoir-faire, rattrapage) ; formats 1 à 3 toujours acceptés ; emplacement vidéo `data-composant="video"` |
| Moteur | v0.6.0 : `importer` (migration), `envoyer` (API d'import), `pdf` (XeLaTeX), workflow réutilisable ; 272 tests |
| Parcours | Les 13 parcours préchargés sont au format du moteur dans `plateforme/` de leurs 4 dépôts (mêmes clés, texte d'origine) |
| Sauvegarde | Chaque nuit à 03 h 35, chiffrée vers B2 ; essai de restauration réel réussi le 6 décembre |

## Le travail de la V1, en lots

Tous faits.

- [x] **Lot 0** — ménage (reste à Alseny : supprimer les branches fusionnées sur GitHub).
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

## La refonte de l'interface, en lots (9–10 décembre 2026)

Toutes faites.

- [x] **Lot 17** — maquette complète dans le canevas (page « Refonte (lot 17) ») : 12 écrans élève, prof, admin,
  « Mes études », téléphone.
- [x] **Lot 18** — coquille : barre latérale fixe sur ordinateur, tiroir et onglets en bas sur téléphone, sélecteur
  d'espace (Administration, Espace prof, Mes études) ; fonds sans quadrillé ; un dessin SVG par chapitre à la place des
  formules ; accueil élève, « Mes cours » et chapitre en bandeaux illustrés ; nouveau logo.
- [x] **Lot 19** — profs affectés à **une matière dans une classe** (droits limités à leurs matières) ; l'admin crée
  leur compte ou leur donne un code d'invitation `PROF-…` (7 jours, une fois) ; page Administration › Profs.
- [x] **Lot 20** — bibliothèque : PDF (séries, fiches, ressources, sujets d'examen) par matière et chapitre, visibles
  dans toutes les classes du chapitre, masquables par classe ; onglets « Séries » et « Ressources » du chapitre ;
  « Examens et concours » dans « Mes cours ».
- [x] **Lot 21** — publication en quatre étapes (rédaction → brouillon → relecture → publié) ; accueil admin ;
  accueil prof « Aujourd'hui » ; page classe du prof en onglets.
- [x] **Lot 22** — formules `$…$` dans les textes des profs, 404 en français, finitions et vérification visuelle.
- [x] **Lot 23** (10 décembre, demandé par Alseny, PR #52) — logo MathNexus d'Alseny redessiné en SVG (application, favicon,
  icônes) ; connexion et inscription : la scène « MathNexus » avec la constellation des sciences (les mathématiques au
  centre, reliées à 8 sciences qui s'allument tour à tour avec une formule), en bandeau sur téléphone.
- [x] **Lot 24** (10 décembre, après le premier essai d'Alseny, PR #53) — sessions selon le rôle (avant : 14 jours pour
  tous) et « Déconnecter mes autres appareils » ; lien d'invitation ouvert en étant connecté : « Tu es déjà connecté » ;
  8 niveaux de classe ; recherche, filtres et groupes par matière des parcours ; macros KaTeX de la physique (`\U{s}`…)
  et test sur toutes les formules des parcours ; leçon gardée dans sa colonne (le sommaire ne recouvre plus le texte).
- [x] **Lot 25** (11 décembre, demandé par Alseny, PR #54) — Administration › Élèves (admin seul) : chercher, modifier
  nom, téléphone, mineur et parent, changer de classe, suspendre, archiver, supprimer définitivement, mot de passe
  provisoire envoyé par WhatsApp ; « Mot de passe oublié ? » (demande à l'admin) ; session perdue détectée partout ;
  menu Affichage qui se ferme seul.

## La refonte visuelle, en lots (21 décembre 2026)

Demandée par Alseny, hors feuille de route. Maquette validée : « MathNexus — refonte visuelle, 3 directions »
(direction B « Papier et ciel » le jour, A « Nuit du Sahel » le soir, un vrai hibou filmé).

- [x] **Lot 31** (PR #70) — couleurs du jour et du soir, polices Atkinson Hyperlegible Next et Fraunces.
- [x] **Lot 32** (PR #70) — quatre tailles d'écran : téléphone, tablette (colonne d'icônes), portable, grand écran ;
  tableaux qui défilent dans leur cadre.
- [x] **Lot 33** (PR #70) — quatre scènes animées (gravitation, oscillations, division cellulaire, radioactivité), le lien
  maths-sciences sur chaque chapitre, « Le lien du jour » sur l'accueil élève.
- [x] **Lot 34** (PR #70) — le hibou réel en clip (5 s, sans son), dans une petite fenêtre.
- [x] **Lot 35** (PR #72 et #73, fusionnées le 21 décembre) — après son essai : le hibou n'était qu'une
  petite fenêtre et les fonds animés de la maquette ne se voyaient pas. Fait : **le hibou en grand**, en fond de toute la page de
  connexion (formulaire en carte au centre), du bandeau d'accueil élève, des félicitations et de la page introuvable ; sa photo dans les écrans vides de
  l'élève ; **le hibou du coin** en bas à droite sur ordinateur (raccourcis de l'espace, pas de chat) ; **ciel étoilé qui
  dérive** sur tous les bandeaux ; la constellation des sciences reste la scène de l'inscription. Puis relecture des pages prof et admin aux 4 tailles,
  jour et soir (contrastes et débordements corrigés), et un vrai bouton de retour dans le lecteur, le devoir et le carnet.
  Reste : remettre à jour `e2e/v1.mjs` ; d'autres clips du hibou (bravo, réflexion).
- [x] **Lot 36** (21 et 29 décembre, choix d'Alseny) — de vraies vidéos en fond des bandeaux, une par matière ; une matière
  sans vidéo garde son dessin animé. Sciences physiques (satellite en orbite, 2 890 crédits ElevenLabs), puis le 29/12
  Mathématiques, Informatique, Réseaux et sécurité (vidIQ, 90 crédits).

- [x] **Lot 39** (21 décembre, demandé par Alseny) — « Mon profil » (changer son mot de passe ; le reste passe par
  l'admin), galerie de 14 thèmes (dont Noir et 11 thèmes sombres tirés de palettes libres : Catppuccin, Tokyo Night,
  Rosé Pine, Dracula, Nord…), panneau du hibou fermé au clic ailleurs.

## Simplicité sur téléphone (demandé par Alseny le 22 décembre 2026)

Priorité : une application facile pour tous, de la 6e à la Terminale, d'abord sur téléphone (classes de référence :
6e, 3e, Terminale). Maquette : [accueil simple sur téléphone](https://claude.ai/artifact/BE7qmYMwSxjcMPocYqq4Hc).
Règle : le logo MathNexus passe toujours avant le hibou, qui est l'assistant de l'élève.

- [x] **Lot 40** (23 décembre) — un seul accueil avec une chose à faire en premier, « Mes progrès » à part, devoir en trois
  gestes, vocabulaire simple, espace « Moi », logo en tête, humeurs du hibou, retrait du hibou du coin, page des conditions
  (texte à relire par Alseny), erreurs d'inscription en une fois, évaluation à passer avant de terminer, fractions acceptées.
- [x] **Lots 42 et 43** (23 décembre) — leçons écran par écran, essayées puis remplacées : la leçon défile en entier, un seul
  bouton à la fin enchaîne ; écrans de l'élève revus sur tablette et ordinateur.
- [x] **Lot 44** (23 décembre, demandé par Alseny) — retrouver un parcours : filtres par classe, matière et état en boutons, liste rangée
  de la 6e au master, filtres gardés au retour ; « Espace prof » devient « Mes classes », page « Profs » retirée du menu.
- [x] **Lot 45** (24 décembre, demandé par Alseny) — le hibou bouge sans qu'on le touche : une image animée remplace la vidéo quand
  le téléphone refuse de la lancer (iPhone en mode économie d'énergie). Reste : l'essai sur son iPhone.
- [x] **Lot 46** (29 décembre, demandé par Alseny) — supprimer un parcours (ce qui sera perdu est affiché, titre à retaper) et le
  détacher d'une classe (travail gardé) ; ni l'un ni l'autre ne revient au déploiement suivant.
- [x] **Lot 47** (30 décembre, demandé par Alseny) — suivi de tous les élèves, toutes classes, et journal de chacun jour par jour ;
  résumé sur les accueils ; filtres par classe, parcours et période.
- [ ] **Lot 41** (plan de sécurité validé le 23 décembre ; **41a** : connexion plus sûre ; **41b** : identifiant de connexion sans téléphone ; **41c codé** : routes de l'admin, en ligne quand sa double authentification sera active ; reste 41d et 41e) — comptes d'élèves sans téléphone, créés par l'admin seul.
- [ ] **Essai** avec quelques élèves de 6e, 3e et Terminale avant toute nouvelle fonction.

**Fini quand** : toutes les cases sont cochées (fait), `e2e/v1.mjs` passe sur le domaine (à relancer par Alseny après
les gestes : la session n'atteint pas le domaine), une restauration de sauvegarde a réussi (fait), et chaque écran de
la maquette existe dans l'application (fait).

## Après la V1

Trois versions sont décidées : **V1 pilote** (parcours prépa et Terminale S2, gratuit), **V2 tes classes**,
**V3 l'ouverture** au public.

Reste noté pour plus tard (CLAUDE.md, « À reprendre plus tard ») : questions à barème auto-corrigées dans le paquet,
atelier Pyodide interactif dans une iframe isolée, passage des sites des parcours au moteur (parcours par parcours),
notifications « push » (clés VAPID), mot de passe ≥ 12 pour les profs, chiffrement du secret TOTP,
`--require-hashes`, Python 3.14 partout (image, CI, PC) quand ce sera utile.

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
| Master · MCS | Toi (classe privée « Recherche MCS Alseny DIALLO ») | `parcours-complexite`, `fondements-maths-mcs`, `reseaux-securite` | `etudes-master` |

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

**Le circuit d'un parcours** : rédaction dans le projet Cours · … → dépôt du parcours (`plateforme/<slug>/`) →
`moteur verifier` → poussée sur `main` : la tâche « Plateforme » construit le paquet et l'envoie en brouillon (si le
secret `MATHNEXUS_CLE_DEPLOIEMENT` existe) → Administration › Parcours › « Relire » (ce qui change, contrôles) →
« Publier ». PDF : `moteur pdf --dossier plateforme/<slug>`.

**Le circuit d'une série ou d'une fiche en PDF** : Mes classes › Bibliothèque → matière → chapitre (ou « Examens et
concours ») → glisser le PDF, le corrigé et sa date de publication → « Déposer ». Le document apparaît dans toutes les
classes qui suivent le chapitre.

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
