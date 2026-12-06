# Essais de restauration (lot 1e)

Une sauvegarde n'existe que si on a réussi à la restaurer. Procédure : `deploiement/README.md`, section 7.5.
À refaire après chaque changement de la base ou des scripts de sauvegarde, et au moins une fois par trimestre.
Une ligne par essai, recopiée de la sortie de `mathnexus-restaurer essai` (aucune donnée d'élève).

| Date de l'essai | Sauvegarde restaurée | Version du code (sauvegarde / en service) | Durée | Résultat | Écarts de lignes production / essai | Remarques |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-04 (CI, PR #13) | `quotidien/2026-12-05T033000Z` (date imposée), pile de la CI, faux B2 local | identiques | 19 s | réussi | aucun (toutes les tables égales) | essai automatique de la tâche `deploiement`, refait à chaque CI ; autre clé refusée |
| 2026-12-06 (serveur, vrai B2) | `quotidien/2026-12-06T191226Z` (première sauvegarde réelle, compartiment `mathnexus-sauvegardes`) | `8ccf741f6406` / `8ccf741f6406` | 145 s | **réussi** | aucun (toutes les tables égales) | juste après la copie de la base de Vercel (lot 1f) ; 0 fichier (aucune photo dans la base copiée) ; clé privée par le tuyau SSH depuis le PC |
