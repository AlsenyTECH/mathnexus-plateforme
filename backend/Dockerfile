FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Le serveur ne tourne jamais en root.
RUN useradd --create-home --uid 10001 mathnexus && chown -R mathnexus /app
USER mathnexus

EXPOSE 8000
# Migrations, fichiers statiques, préparation de la plateforme, puis gunicorn (voir demarrer.sh).
CMD ["sh", "demarrer.sh"]
