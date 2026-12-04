# Essais de restauration (lot 1e)

Une sauvegarde n'existe que si on a réussi à la restaurer. Procédure : `deploiement/README.md`, section 7.5.
À refaire après chaque changement de la base ou des scripts de sauvegarde, et au moins une fois par trimestre.
Une ligne par essai, recopiée de la sortie de `mathnexus-restaurer essai` (aucune donnée d'élève).

| Date de l'essai | Sauvegarde restaurée | Version du code (sauvegarde / en service) | Durée | Résultat | Écarts de lignes production / essai | Remarques |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-04 (CI, PR #13) | `quotidien/2026-12-05T033000Z` (date imposée), pile de la CI, faux B2 local | identiques | 19 s | réussi | aucun (toutes les tables égales) | essai automatique de la tâche `deploiement`, refait à chaque CI ; autre clé refusée |
| à faire | première sauvegarde réelle du serveur, dans le vrai B2 | | | | | Alseny, `deploiement/README.md` 7.5 |
