# Revue OWASP ASVS 4.0.3 niveau 2 — plateforme MathNexus (V1)

Lot 5, 07/12/2026, faite sur le code (`main` après le lot 16 + lot 5). « OK » = exigence tenue et prouvée par un
test ou un réglage ; « Partiel » / « Écart » = expliqué dans la colonne de droite.

| Chapitre | Exigences regardées | État | Où / remarque |
| --- | --- | --- | --- |
| V1 Architecture | 1.1.2 modèle de menaces, 1.4.1 contrôle d'accès en un seul point, 1.14.1 séparation des composants | OK | `docs/securite/MODELE_DE_MENACES.md`, `organisations/acces.py`, réseau Docker interne |
| V2.1 Mots de passe | 2.1.1 longueur ≥ 12 | **Écart accepté** | 8 au moins (élèves mineurs, téléphone) ; validateurs Django (courant, numérique, ressemblance) |
| | 2.1.7 mots de passe compromis | Partiel | Liste des mots de passe courants de Django, pas de base de fuites (aucun appel externe) |
| V2.2 Authentification | 2.2.1 anti-automatisation | OK | 5 essais/min par compte, 60/min par adresse, pause de 15 min après 10 échecs, aussi sur `/gestion/login/` (lot 41a) ; 10 codes TOTP/min, 5 codes faux annulent l'attente |
| | 2.2.3 notification | Partiel | Journal d'audit ; pas d'avertissement par message (V2) |
| V2.4 Stockage | 2.4.1 hachage adapté | OK | Argon2id (`PASSWORD_HASHERS`) |
| V2.5 Récupération | 2.5.x | OK | Pas de récupération en libre-service : « Mot de passe oublié ? » (lot 25) ne crée qu'une demande, l'admin vérifie que c'est bien l'élève puis donne un mot de passe provisoire (valable 7 jours, à changer avant tout le reste : imposé par le serveur depuis le lot 41a ; appareils déconnectés) ; même réponse que le numéro existe ou non, 5 demandes/h ; `reinitialiser_totp` sur le serveur pour la double authentification |
| V2.8 OTP | 2.8.1 durée de vie, 2.8.3 algorithme approuvé, 2.8.4 usage unique, 2.8.7 codes de secours | OK | TOTP RFC 6238 (30 s, ±1 pas), anti-rejeu `dernier_pas`, codes de secours hachés |
| V3 Sessions | 3.2.1 nouveau jeton à la connexion, 3.3.1 déconnexion, 3.3.2 durée des sessions, 3.3.4 voir et fermer ses autres sessions, 3.4.1–3.4.3 Secure/HttpOnly/SameSite, 3.7.1 réauthentification | OK (3.3.4 depuis le lot 24) ; 3.3.2 : **écart accepté** (2 h sans activité au lieu de 30 min pour l'admin et les profs, choix d'Alseny le 25/12) | `login()` (rotation), cookies `Secure`, `HttpOnly`, `SameSite=Lax` ; mot de passe redemandé pour activer ou couper le TOTP ; `comptes/sessions.py` : admin et profs 2 h sans activité et 12 h au plus, élèves 7 jours et 30 jours (avant : 14 jours pour tous, défaut de Django, trouvé par Alseny le 10/12) ; « Déconnecter mes autres appareils » |
| V4 Contrôle d'accès | 4.1.1 côté serveur, 4.1.3 moindre privilège, 4.2.1 IDOR, 4.3.1 admin à double authentification | OK | Un test par règle (404 hors périmètre), UUID, `TOTP_OBLIGATOIRE` |
| V5 Entrées | 5.1.3 validation, 5.2.1 HTML nettoyé, 5.3.3 échappement, 5.3.4 SQL paramétré | OK | Serializers DRF, `paquet.py` + DOMPurify, React échappe, ORM seulement |
| | 5.2.2 / 5.3 injection CSV | OK | `suivi/outils.py::neutraliser` |
| V7 Journaux | 7.1.1 pas de secrets, 7.1.3 événements de sécurité, 7.3.1 journal protégé | OK | Journal d'audit en base (lecture admin) avec la vraie adresse de la personne (lot 41a ; avant : celle de Caddy), Sentry sans PII |
| V8 Données | 8.2.1 pas de cache des données sensibles, 8.3.1 données sensibles hors URL | OK | Service worker sans `/api/`, aucun identifiant ni jeton dans les adresses |
| | 8.3.4 données de mineurs | OK | Téléphone du parent seulement, pas d'adresse ni de date de naissance |
| V9 Communications | 9.1.1 TLS partout, HSTS | OK | Caddy (certificats automatiques), HSTS 1 an |
| V10 Code malveillant | 10.3.2 intégrité des dépendances | Partiel | Versions épinglées, Dependabot ; pas de hachages `--require-hashes` |
| V11 Logique métier | 11.1.2 limites de fréquence, 11.1.4 anti-automatisation | OK | Limites par route (connexion, TOTP, questions, erreurs) |
| V12 Fichiers | 12.1.1 taille, 12.2.1 type, 12.4.1 stockage hors racine web, 12.5.2 servis comme pièce jointe | OK | Photos ≤ 10 Mo, signatures vérifiées, volume privé, `Content-Disposition` |
| V13 API | 13.1.3 pas de jetons dans les URL, 13.2.3 CSRF | OK | Session + CSRF sur toutes les écritures |
| V14 Configuration | 14.1.x construction reproductible, 14.4.x en-têtes (CSP, nosniff, frame-ancestors, Referrer-Policy) | OK | Compose, CI, `manage.py check --deploy`, en-têtes Caddy et Django |

## Suites

1. Relever la longueur minimale à 12 pour les profs et l'admin (V2).
2. Chiffrer le secret TOTP quand une bibliothèque de chiffrement sera autorisée.
3. Prévenir l'utilisateur d'une nouvelle connexion (message dans l'application, V2).
4. `pip install --require-hashes` dans l'image (V2).
