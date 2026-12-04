#!/bin/sh
# Démarrage du conteneur de l'API (production, Docker Compose).
# Chaque commande peut être relancée sans risque : rien n'est écrasé (voir initialiser_plateforme).
set -eu

python manage.py migrate --noinput
python manage.py sortir_fichiers_de_la_base   # photos et sujets restés en base → dossier privé (lot 1c)
python manage.py collectstatic --noinput
python manage.py initialiser_plateforme   # organisation, année, admin, parcours préchargés
python manage.py preparer_pilote          # classes du pilote

# exec : gunicorn remplace ce script et reçoit directement l'arrêt envoyé par Docker (arrêt propre).
# --timeout 60 : marge pour les gros envois ; Caddy met de toute façon les corps de requête en mémoire
# avant de les passer à l'API (un téléphone lent n'occupe donc pas un worker).
exec gunicorn config.wsgi:application \
    --bind 0.0.0.0:8000 \
    --workers 3 \
    --timeout 60 \
    --access-logfile -
