FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Le serveur ne tourne jamais en root.
# staticfiles existe dans l'image avec le bon propriétaire : Docker recopie ce propriétaire dans le volume
# « statiques » à sa création (sinon le dossier monté appartient à root et collectstatic échoue).
RUN useradd --create-home --uid 10001 mathnexus && mkdir -p /app/staticfiles && chown -R mathnexus /app
USER mathnexus

EXPOSE 8000
# Migrations, fichiers statiques, préparation de la plateforme, puis gunicorn (voir demarrer.sh).
CMD ["sh", "demarrer.sh"]
