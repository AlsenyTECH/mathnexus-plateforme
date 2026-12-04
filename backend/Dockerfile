FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Le serveur ne tourne jamais en root.
# staticfiles et fichiers existent dans l'image avec le bon propriétaire : Docker recopie propriétaire et droits
# dans un volume neuf à sa création (sinon le dossier monté appartient à root et l'API ne peut pas y écrire).
# fichiers (photos de copies, sujets) : 700, lisible par le seul utilisateur mathnexus.
RUN useradd --create-home --uid 10001 mathnexus \
    && mkdir -p /app/staticfiles /app/fichiers \
    && chown -R mathnexus /app \
    && chmod 700 /app/fichiers
USER mathnexus

EXPOSE 8000
# Migrations, fichiers statiques, préparation de la plateforme, puis gunicorn (voir demarrer.sh).
CMD ["sh", "demarrer.sh"]
