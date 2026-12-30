"""Réglages de la plateforme Mathnexus.

Tout ce qui change entre le poste de développement et la production passe par des
variables d'environnement (voir .env.example). Aucun secret dans le dépôt.
"""
import os
from pathlib import Path

import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent


def env_bool(nom, defaut=False):
    return os.environ.get(nom, str(defaut)).lower() in {"1", "true", "oui", "yes"}


def env_liste(nom, defaut=""):
    return [x.strip() for x in os.environ.get(nom, defaut).split(",") if x.strip()]


DEBUG = env_bool("DJANGO_DEBUG", False)

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = "dev-uniquement-ne-jamais-utiliser-en-production"
    else:
        raise RuntimeError("DJANGO_SECRET_KEY doit être défini hors du mode DEBUG.")

ALLOWED_HOSTS = env_liste("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = env_liste("DJANGO_CSRF_TRUSTED_ORIGINS", "")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "comptes",
    "organisations",
    "contenus",
    "progression",
    "evaluations",
    "devoirs",
    "suivi",
    "systeme",
    "ressources",
    "seances",
    "exercices",
    "ia",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "comptes.sessions.Middleware",  # lot 24 : durée des sessions selon le rôle
    "comptes.totp.Middleware",  # lot 5 : double authentification
    "comptes.provisoire.Middleware",  # lot 41a : mot de passe provisoire à changer d'abord
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Base de données : PostgreSQL en production (DATABASE_URL, conteneur « db »), SQLite par défaut en développement.
# Connexions gardées 60 s (un serveur qui tourne en continu). DB_POOLER=1 seulement derrière un pooler en mode
# transaction (PgBouncer) : pas de curseur côté serveur.
DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'dev.sqlite3'}",
        conn_max_age=60,
        conn_health_checks=True,
    )
}
if env_bool("DB_POOLER", False):
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True

# Cache : Redis (REDIS_URL, conteneur « redis » en production), partagé par les workers gunicorn : c'est lui qui
# tient la limitation des tentatives de connexion. Mémoire locale en développement et dans les tests.
REDIS_URL = os.environ.get("REDIS_URL")
if REDIS_URL:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

AUTH_USER_MODEL = "comptes.Utilisateur"

# Argon2id en premier : c'est lui qui hache les nouveaux mots de passe.
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
    {"NAME": "comptes.validateurs.DifferentDuNomDeConnexion"},      # lot 41c
]

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = "Africa/Dakar"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- API ---------------------------------------------------------------------
REST_FRAMEWORK = {
    "EXCEPTION_HANDLER": "config.exceptions.gestionnaire",
    # Sessions par cookie HttpOnly ; DRF impose le jeton CSRF aux requêtes authentifiées.
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["comptes.permissions.EstConnecteEtActif"],
    # Lot 41a : combien de mandataires de confiance devant Django ? Caddy en production, personne en local.
    # Sert à lire la vraie adresse (comptes/adresse.py). À augmenter si un CDN est mis un jour devant Caddy.
    "NUM_PROXIES": 0 if DEBUG else 1,
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.ScopedRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {
        "totp": os.environ.get("LIMITE_TOTP", "10/min"),
        "inscription": os.environ.get("LIMITE_INSCRIPTION", "10/hour"),
        "mot_de_passe_oublie": os.environ.get("LIMITE_MOT_DE_PASSE_OUBLIE", "5/hour"),  # lot 25
        "changer_mot_de_passe": os.environ.get("LIMITE_CHANGER_MOT_DE_PASSE", "10/hour"),  # lot 39
        "erreurs_client": os.environ.get("LIMITE_ERREURS_CLIENT", "20/hour"),
        "je_ne_comprends_pas": os.environ.get("LIMITE_JE_NE_COMPRENDS_PAS", "10/hour"),
        "questions": os.environ.get("LIMITE_QUESTIONS", "20/hour"),                    # lot 50, élèves seulement
        "messages_question": os.environ.get("LIMITE_MESSAGES_QUESTION", "40/hour"),
    },
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}

# --- Limites de connexion (lot 41a, comptes/limites.py) ------------------------------------------------
# L'ancien réglage LIMITE_CONNEXION (5/min par adresse, encore dans le .env du serveur) n'est plus lu : il bloquait
# une classe entière sur le même Wi-Fi.
CONNEXION_PAR_COMPTE = int(os.environ.get("CONNEXION_PAR_COMPTE", "5"))      # essais par minute
CONNEXION_PAR_ADRESSE = int(os.environ.get("CONNEXION_PAR_ADRESSE", "60"))   # essais par minute
CONNEXION_ECHECS_MAX = int(os.environ.get("CONNEXION_ECHECS_MAX", "10"))     # échecs avant la pause
CONNEXION_PAUSE = int(os.environ.get("CONNEXION_PAUSE", "900"))              # secondes
MOT_DE_PASSE_PROVISOIRE_JOURS = 7      # comptes/provisoire.py ; le message à l'élève le dit aussi

# --- Vidéos Bunny Stream (lot 7) : désactivées tant que les trois réglages ne sont pas mis -------------
# Bibliothèque (Stream → la bibliothèque → API : « Video Library ID » et « API Key ») ; clé de jeton :
# Stream → Security → « Embed view token authentication » activé, « Token authentication key ».
BUNNY_BIBLIOTHEQUE = os.environ.get("BUNNY_BIBLIOTHEQUE", "")
BUNNY_CLE_API = os.environ.get("BUNNY_CLE_API", "")
BUNNY_CLE_JETON = os.environ.get("BUNNY_CLE_JETON", "")
BUNNY_DUREE_JETON = int(os.environ.get("BUNNY_DUREE_JETON", str(4 * 3600)))

# --- Double authentification (lot 5) ----------------------------------------------
# 1 : l'admin et les profs doivent activer la double authentification (TOTP) pour utiliser l'application.
# À mettre seulement après avoir enrôlé le compte admin (Mon compte → Sécurité).
TOTP_OBLIGATOIRE = os.environ.get("TOTP_OBLIGATOIRE", "0") == "1"

# --- Aide à la correction par IA (plan du 16/12) : ÉTEINTE tant que ces trois réglages ne sont pas donnés --------
IA_ACTIVE = os.environ.get("IA_ACTIVE", "0") == "1"
IA_CLE = os.environ.get("IA_CLE", "")
IA_MODELE = os.environ.get("IA_MODELE", "")
IA_URL = os.environ.get("IA_URL", "https://api.anthropic.com/v1/messages")
IA_PAR_JOUR = int(os.environ.get("IA_PAR_JOUR", "40"))   # propositions par prof et par jour

# --- Le hibou répond aux élèves (lot 51) : ÉTEINT aussi, et à part de l'aide à la correction ----------------------
# Il utilise IA_CLE et IA_URL. HIBOU_MODELE vide : le même modèle que IA_MODELE.
HIBOU_ACTIF = os.environ.get("HIBOU_ACTIF", "0") == "1"
HIBOU_MODELE = os.environ.get("HIBOU_MODELE", "") or IA_MODELE
HIBOU_PAR_JOUR = int(os.environ.get("HIBOU_PAR_JOUR", "15"))      # réponses par élève et par jour
HIBOU_PAR_MOIS = int(os.environ.get("HIBOU_PAR_MOIS", "3000"))    # réponses par mois, tous les élèves ensemble

# --- Sessions et cookies -----------------------------------------------------
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
# Lot 24 (comptes/sessions.py) : durée des sessions selon le rôle, en secondes. Le cookie suit l'inactivité permise ;
# SESSION_COOKIE_AGE n'est qu'un plafond de secours (la durée maximale la plus longue).
SESSION_INACTIVITE_PRIVILEGIE = int(os.environ.get("SESSION_INACTIVITE_PRIVILEGIE", str(30 * 60)))
SESSION_DUREE_MAX_PRIVILEGIE = int(os.environ.get("SESSION_DUREE_MAX_PRIVILEGIE", str(12 * 3600)))
SESSION_INACTIVITE_ELEVE = int(os.environ.get("SESSION_INACTIVITE_ELEVE", str(7 * 24 * 3600)))
SESSION_DUREE_MAX_ELEVE = int(os.environ.get("SESSION_DUREE_MAX_ELEVE", str(30 * 24 * 3600)))
SESSION_COOKIE_AGE = max(SESSION_DUREE_MAX_PRIVILEGIE, SESSION_DUREE_MAX_ELEVE)
CSRF_COOKIE_SAMESITE = "Lax"

# --- Durcissement en production ------------------------------------------------
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = env_bool("DJANGO_SSL_REDIRECT", True)
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 365
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = "same-origin"
    X_FRAME_OPTIONS = "DENY"

# Nombre d'appareils connectés en même temps par compte (partage de comptes).
MAX_SESSIONS_PAR_COMPTE = int(os.environ.get("MAX_SESSIONS_PAR_COMPTE", "2"))

# Empreinte SHA-256 de la clé du moteur de parcours (jamais la clé elle-même).
# Générer : python3 -c "import secrets,hashlib; k=secrets.token_urlsafe(40); print(k); print(hashlib.sha256(k.encode()).hexdigest())"
CLE_DEPLOIEMENT_SHA256 = os.environ.get("CLE_DEPLOIEMENT_SHA256", "")

# Photos de copies et sujets joints (lot 1c) : dossier privé, jamais servi directement (voir devoirs/stockage.py).
# Production : volume Docker « fichiers » monté sur /app/fichiers. Local : backend/fichiers (ignoré par git).
FICHIERS_RACINE = os.environ.get("FICHIERS_RACINE", str(BASE_DIR / "fichiers"))

# Paquets de parcours : 25 Mo au plus (vérifié aussi par contenus.paquet).
DATA_UPLOAD_MAX_MEMORY_SIZE = 26 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 26 * 1024 * 1024

# Suivi des erreurs (lot 1g) : Sentry, seulement si SENTRY_DSN est défini (offre gratuite). Sans données personnelles.
# Les erreurs du navigateur arrivent par /api/erreurs-client/ et passent par le journal « mathnexus.client ».
SENTRY_DSN = os.environ.get("SENTRY_DSN", "")
if not DEBUG:
    from systeme.surveillance import configurer_sentry

    configurer_sentry(SENTRY_DSN, os.environ.get("SENTRY_ENVIRONNEMENT", "production"))

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {"mathnexus": {"handlers": ["console"], "level": "INFO"}},
}

# Celery (lot 6) : Redis comme boîte aux lettres (base 1, le cache utilise la 0). Sans REDIS_URL (développement,
# tests), les tâches s'exécutent tout de suite dans le même processus : rien à lancer à côté.
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL") or (REDIS_URL.rsplit("/", 1)[0] + "/1" if REDIS_URL else "memory://")
CELERY_TASK_ALWAYS_EAGER = not REDIS_URL
CELERY_TASK_IGNORE_RESULT = True
CELERY_TIMEZONE = TIME_ZONE
CELERY_WORKER_HIJACK_ROOT_LOGGER = False
