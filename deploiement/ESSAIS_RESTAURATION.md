# Essais de restauration (lot 1e)

Une sauvegarde n'existe que si on a réussi à la restaurer. Procédure : `deploiement/README.md`, section 7.5.
À refaire après chaque changement de la base ou des scripts de sauvegarde, et au moins une fois par trimestre.
Une ligne par essai, recopiée de la sortie de `mathnexus-restaurer essai` (aucune donnée d'élève).

| Date de l'essai | Sauvegarde restaurée | Version du code (sauvegarde / en service) | Durée | Résultat | Écarts de lignes production / essai | Remarques |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-05 (CI) | `quotidien/2026-12-05T033000Z`, base et fichiers de la pile de la CI | identiques | — | réussi à chaque CI (faux B2 local) | aucun | essai automatique de la tâche `deploiement` |
