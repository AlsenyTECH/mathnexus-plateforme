# Modèle de menaces — plateforme MathNexus (V1)

Lot 5, 07/12/2026. Méthode : STRIDE sur les flux de données ; mis à jour à chaque lot qui ajoute une surface.

## 1. Ce qu'on protège

| Bien | Pourquoi |
| --- | --- |
| Données d'élèves, souvent **mineurs** (nom, téléphone, téléphone du parent, notes, copies photographiées, carnet d'erreurs) | Données personnelles d'enfants : confidentialité et intégrité |
| Comptes admin et profs | Ils voient toutes les données d'une classe, publient les contenus, valident les comptes |
| Contenus premium et corrigés non publiés | Valeur pédagogique ; un corrigé vu avant l'échéance fausse l'évaluation |
| Résultats d'évaluation (score, temps par question) | Intégrité : la note doit être celle que le serveur calcule |
| Disponibilité pendant les séances | Une classe entière dépend du site au même moment |
| Sauvegardes | Contiennent toute la base |

## 2. Acteurs et frontières de confiance

```
Navigateur (élève, parent, prof, admin)
   │ HTTPS (Caddy, HSTS) ── frontière 1 : Internet
   ▼
Caddy ─▶ API Django (gunicorn) ─▶ PostgreSQL, Redis   ── frontière 2 : réseau Docker interne
             │                └─▶ volume privé « fichiers » (photos, PDF)
             ├─▶ worker et beat Celery
             └─▶ Sentry (erreurs sans données personnelles, si activé)
Serveur ─▶ B2 (sauvegardes chiffrées age, Object Lock)  ── frontière 3
GitHub Actions ─▶ SSH clé à commande forcée (deployer.sh) ── frontière 4
Moteur de contenu ─▶ paquets ZIP importés par l'admin    ── frontière 5 (contenu non fiable)
```

Attaquants envisagés : élève curieux ou malveillant (le plus probable), compte volé (mot de passe deviné, partagé),
personne extérieure qui scanne le site, paquet de contenu piégé, fuite d'une sauvegarde, accès au dépôt GitHub.
Hors champ V1 : attaquant qui contrôle l'hébergeur ou le poste d'Alseny.

## 3. Menaces (STRIDE) et contre-mesures

| # | Menace | Contre-mesure en place | Preuve |
| --- | --- | --- | --- |
| S1 | Usurpation d'un compte élève par mot de passe deviné | Argon2id, 5 essais/min par compte et 60/min par adresse, pause de 15 min après 10 échecs, `/gestion/login/` compris (lot 41a) ; réponse identique compte inconnu/mot de passe faux | `comptes/tests` |
| S2 | Usurpation d'un compte admin ou prof | **Double authentification TOTP** (lot 5), anti-rejeu, codes de secours hachés à usage unique, `TOTP_OBLIGATOIRE=1` | `test_totp.py` |
| S3 | Contournement du TOTP par l'admin Django (`/gestion/login/`) | Middleware : session sans code → déconnectée | `test_la_connexion_par_l_admin_django_ne_contourne_pas_le_totp` |
| S4 | Partage d'un compte | 2 appareils au plus, les plus anciens déconnectés | `test_au_plus_deux_appareils_par_compte` |
| T1 | Score d'évaluation modifié par le client | Score, échéance et temps calculés par le serveur | `test_rien_de_la_correction_avant_la_fin` |
| T2 | Paquet piégé (script, `on…`, `javascript:`) | Contrôle à l'import (`paquet.py`) **et** DOMPurify à l'affichage ; CSP `default-src 'self'` | `contenus/tests` |
| T2 bis | Code Python hostile dans un atelier (lot 48), écrit par l'élève ou collé | Exécuté dans le navigateur seulement, dans un cadre `sandbox="allow-scripts"` : origine à part, aucun réseau, fil arrêté après 10 s. Le verdict vient du navigateur : un élève peut tricher pour lui-même (accepté, entraînement) | `atelier-python.test.ts`, `e2e/atelier-python.mjs` |
| T3 | Formule injectée dans l'export des notes (CSV/Excel) | Cellules `= + - @` préfixées | `test_export_csv` |
| R1 | Action sensible niée | Journal d'audit (validation, rôles, exports, TOTP, suppression) | tests par action |
| I1 | Élève qui lit les données d'une autre classe | Périmètre unique (`organisations/acces.py`), 404 hors périmètre | un test par règle |
| I2 | Bonnes réponses vues avant la fin | Jamais envoyées avant la fin de la tentative | test dédié |
| I3 | Photos de copies lisibles par URL devinée | Volume privé, servi après contrôle des droits, UUID, métadonnées EXIF retirées | `devoirs/tests` |
| I4 | Données personnelles dans les journaux d'erreurs | Sentry `send_default_pii=False` + nettoyage ; erreurs du navigateur sans corps | `systeme/tests` |
| I5 | Fuite d'une sauvegarde | Chiffrée par age avant l'envoi ; clé privée hors serveur | `deploiement/tests` |
| I6 | Données personnelles dans le cache du service worker | `/api/` et `/gestion/` jamais en cache | `finitions.test.ts` |
| I7 | Questions d'élèves lues par un autre (texte, photos, voix de mineurs) | L'élève : les siennes, tant qu'il est dans la classe ; le prof : ses classes et ses matières ; 404 sinon ; fichiers privés, type lu dans les octets ; vocaux effacés six mois après la fin de la question, un an au plus | `seances/tests/test_conversations.py` |
| I8 | Données d'un élève envoyées au fournisseur d'IA (hibou, lot 51) | Éteint par défaut ; accord noté par élève ; ni nom, ni numéro, ni classe, ni identifiant ; l'écran demande de ne pas les écrire. **Reste** : ce que l'élève écrit ou photographie lui-même | `ia/tests/test_hibou.py` |
| T4 | Faux contexte ou consigne glissée dans une question (« ignore tes règles ») | Le navigateur n'envoie qu'un numéro de repère, le passage vient du serveur ; le hibou n'a aucun outil ni accès à la base, sa réponse est affichée comme du texte. **Reste** : il peut être détourné ou se tromper ; le prof relit et signale | tests des deux fichiers |
| D3 | Coût de l'IA ou file bloquée | Plafonds par élève et par jour, et par mois ; réponse dans Celery ; abandon au bout de 3 min | `test_plafonds`, `test_trop_tard_et_deux_fois` |
| D1 | Saturation (connexions, « Je ne comprends pas », erreurs client) | Limites par route (DRF), tailles de fichiers plafonnées, 507 disque plein | tests de limites |
| D2 | Panne du serveur pendant un cours | Santé vue d'Internet (UptimeRobot), retour automatique au déploiement | `deployer.yml` |
| E1 | Élève qui appelle une route de prof | Permissions côté serveur, jamais côté interface seule | tests 403/404 |
| E2 | Compromission de la clé de déploiement | Clé `restrict,command=` : ne peut que lancer `deployer.sh` | `test_la_cle_est_forcee_et_restreinte` |
| E3 | Secret dans le dépôt | `.env` 600 hors git, secrets GitHub `production`, empreinte de la clé moteur seulement | revue |

## 4. Risques acceptés (V1)

- Mot de passe de 8 caractères au moins (ASVS demande 12) : élèves mineurs, saisie au téléphone ; compensé par
  Argon2id, la limite de tentatives et le TOTP des comptes privilégiés. À relever pour les profs en V2.
- Secret TOTP en clair dans la base (la base est chiffrée dans la sauvegarde) : chiffrement applicatif quand une
  bibliothèque de chiffrement sera autorisée.
- Pas de détection d'intrusion ni de pare-feu applicatif (budget) : journaux, Sentry et UptimeRobot.
- Un seul serveur : pas de haute disponibilité ; sauvegarde quotidienne et restauration essayée.
