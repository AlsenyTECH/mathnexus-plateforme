# Compte rendu d'audit de sécurité — MathNexus Education (V1)

*Version publiable : aucun détail exploitable. 07/12/2026.*

**Périmètre.** La plateforme d'apprentissage de MathNexus Education (application web et API, serveur de production,
chaîne de déploiement et sauvegardes), avant l'ouverture à une première classe pilote.

**Référentiel.** OWASP ASVS 4.0.3, niveau 2, appliqué à chaque fonctionnalité pendant le développement, puis revue
d'ensemble et modèle de menaces (STRIDE).

**Ce qui a été vérifié.**
- Contrôle d'accès décidé en un seul endroit côté serveur ; chaque règle est couverte par un test automatique qui
  échoue si on la casse (plusieurs centaines de tests au total, lancés à chaque modification).
- Mots de passe hachés avec Argon2id, limitation des tentatives, double authentification (TOTP) pour les comptes
  qui administrent ou enseignent, sessions par cookie protégées (Secure, HttpOnly, SameSite) avec protection CSRF.
- Contenus pédagogiques importés contrôlés deux fois (à l'import et à l'affichage) contre l'injection de script ;
  politique de sécurité du contenu stricte.
- Corrections et scores calculés uniquement par le serveur ; aucune bonne réponse envoyée avant la fin d'une
  évaluation.
- Données d'élèves mineurs réduites au nécessaire ; photos de copies dans un stockage privé, sans métadonnées.
- Chiffrement de bout en bout du trafic, sauvegardes chiffrées avant de quitter le serveur et protégées contre la
  suppression, restauration réellement essayée.
- Déploiement automatique avec retour en arrière, clé de déploiement limitée à une seule commande.

**Résultat.** Aucune vulnérabilité ouverte connue à la date du rapport. Trois écarts au niveau 2 sont acceptés et
suivis (longueur minimale des mots de passe des élèves, chiffrement applicatif d'un secret, intégrité des
dépendances par empreinte), avec des mesures qui compensent et une échéance en version 2.

**Auteur.** Alseny Diallo, étudiant en Master Mathématiques, Cryptographie et Sécurité (UCAD), développeur de la
plateforme.
