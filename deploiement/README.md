# Mise en service du serveur de production (lot 1b)

Serveur : Contabo Cloud VPS 4, Ubuntu 24.04, compte `ubuntu` (connexion par clé ed25519 déjà en place).
Pile : `docker-compose.yml` à la racine (PostgreSQL 16, Redis, API Django, Caddy qui sert le front et le HTTPS).

Ce serveur est une **installation parallèle** : Vercel reste la production jusqu'à la bascule (lot 1f), qui
recopiera la base actuelle. N'invite pas d'élèves sur cette adresse en attendant.

Dans ce guide, `<ip>` est l'adresse IPv4 du serveur (panneau Contabo, ou `hostname -I` sur le serveur) et
`<ip-tirets>` la même avec des tirets : `203.0.113.10` → `203-0-113-10`. L'adresse provisoire
`<ip-tirets>.sslip.io` pointe d'elle-même vers `<ip>` (service sslip.io) : Caddy peut donc obtenir un vrai
certificat sans nom de domaine. On passera à `app.<domaine>` en changeant trois lignes du `.env`.

## 1. Récupérer le code (clé de déploiement en lecture seule)

Sur le serveur :

```bash
ssh-keygen -t ed25519 -f ~/.ssh/mathnexus_deploiement -N "" -C "serveur-contabo (lecture seule)"
cat ~/.ssh/mathnexus_deploiement.pub
```

Sans phrase de passe : le serveur devra s'en servir seul (lot 1d). Elle ne donne que la **lecture** de ce dépôt.
Sur GitHub : dépôt → Settings → Deploy keys → Add deploy key, coller la clé, **ne pas** cocher « Allow write access ».

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
    IdentityFile ~/.ssh/mathnexus_deploiement
    IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config
git clone git@github.com:AlsenyTECH/mathnexus-plateforme.git ~/mathnexus-plateforme
cd ~/mathnexus-plateforme
```

À la première connexion, ssh affiche l'empreinte de GitHub : elle doit être
`SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU` (ED25519), à comparer avec la page
« GitHub's SSH key fingerprints » de docs.github.com. Sinon, répondre `no`.

## 2. Préparer le serveur

Lis chaque script avant de le lancer (`less deploiement/serveur/01_ssh.sh`). Tous sont rejouables.

```bash
sudo bash deploiement/serveur/01_ssh.sh
```

**Garde cette session ouverte.** Dans un second terminal, sur ton PC :

```bat
ssh ubuntu@<ip>
:: doit marcher (ta clé)
ssh -o PubkeyAuthentication=no ubuntu@<ip>
:: doit répondre « Permission denied (publickey) »
ssh root@<ip>
:: doit être refusé
```

Si la première commande échoue, corrige depuis la session restée ouverte
(`sudo rm /etc/ssh/sshd_config.d/00-mathnexus.conf && sudo systemctl reload ssh` annule tout).

```bash
sudo bash deploiement/serveur/02_pare_feu.sh    # 22 (limité), 80, 443
sudo bash deploiement/serveur/03_swap.sh        # 2 Go, swappiness 10
sudo bash deploiement/serveur/04_docker.sh      # Docker + Compose, dépôt officiel
exit                                            # se reconnecter pour entrer dans le groupe docker
```

## 3. Le fichier `.env` (secrets, uniquement sur le serveur)

```bash
cd ~/mathnexus-plateforme
bash deploiement/serveur/05_env.sh      # SANS sudo : le fichier doit t'appartenir
```

Le script calcule l'adresse `<ip-tirets>.sslip.io`, tire au hasard la clé Django et le mot de passe de
PostgreSQL, et ne pose que trois questions : ton téléphone, ton prénom et ton nom, le mot de passe provisoire
de l'admin (tapé deux fois, rien ne s'affiche pendant la frappe : c'est normal). Le fichier naît lisible par
toi seul (600). Il refuse de remplacer un `.env` existant : `POSTGRES_PASSWORD` ne doit plus changer une fois la
base créée (PostgreSQL ne le lit qu'à la création du volume). Pour corriger une valeur ensuite : `nano .env`.

Ne jamais copier ce fichier ailleurs (ni dans le dépôt, ni dans un chat).

## 4. Démarrer

```bash
docker compose up -d --build
docker compose ps              # db et redis « healthy », api et web « running »
docker compose logs -f api     # migrations, parcours préchargés, classes du pilote, puis gunicorn ; Ctrl+C
docker compose logs web        # Caddy : « certificate obtained successfully »
```

## 5. Vérifier

Sur le serveur :

```bash
sudo bash deploiement/serveur/verifier_serveur.sh
```

Il contrôle SSH, pare-feu, ports réellement en écoute, swap, `.env`, conteneurs, Redis persistant,
`manage.py check --deploy` dans le conteneur, HTTPS, redirection HTTP → HTTPS et en-têtes de sécurité.
Il finit par « Tout est bon. » ou par la liste des échecs.

Depuis ton PC :

```bat
curl.exe -I https://<ip-tirets>.sslip.io/
:: HTTP/2 200, strict-transport-security, content-security-policy
powershell -c "Test-NetConnection <ip> -Port 5432"
:: TcpTestSucceeded : False (PostgreSQL invisible depuis Internet ; idem 6379 et 8000)
```

Puis dans le navigateur : `https://<ip-tirets>.sslip.io`, connexion avec l'admin, changement du mot de passe
provisoire.

En cas de « open .env: permission denied » (fichier créé avec sudo, donc à root) :
`sudo chown ubuntu:ubuntu .env`.

## Au quotidien

```bash
cd ~/mathnexus-plateforme
git pull && docker compose up -d --build     # mettre à jour (automatisé au lot 1d)
docker compose logs --tail 100 api           # journaux (10 Mo × 3 fichiers au plus par service)
docker compose exec api python manage.py <commande>
docker compose down                          # arrêter SANS effacer les données
```

`docker compose down -v` **efface les volumes** (base, Redis, fichiers des devoirs, certificats) : jamais en production.

Les photos de copies et les sujets joints sont dans le volume `fichiers` (`/app/fichiers` dans le conteneur
`api`, seul à le monter). Au démarrage, `sortir_fichiers_de_la_base` y range ce qui serait encore en base (cas de
la base de Vercel restaurée au lot 1f) ; elle écrit « rien à reprendre » sinon. Place prise :
`docker compose exec api du -sh /app/fichiers`.

## Ce que garantissent les tests (`deploiement/tests/`)

- `test_compose.py` lit la configuration résolue par `docker compose config` : seul Caddy publie des ports
  (80, 443) — Docker ouvre les ports publiés **avant** UFW, le pare-feu ne protégerait pas un port publié par
  erreur ; volumes pour PostgreSQL, Redis (AOF), les fichiers des devoirs (montés dans l'API seulement, jamais
  dans Caddy) et les certificats de Caddy ; `restart: unless-stopped` ;
  journaux limités ; refus de démarrer sans `POSTGRES_PASSWORD` ni `DOMAINE`.
- `test_serveur.py` passe la configuration SSH au vrai `sshd -T`, avec un `50-cloud-init.conf` qui remet les
  mots de passe : notre fichier, lu en premier (`00-`), doit l'emporter. Il vérifie aussi les scripts
  (`bash -n`, `set -eu`, shellcheck) et les ports ouverts par le pare-feu.
- `test_env.py` lance `05_env.sh` avec des réponses d'essai : fichier en 600, secrets différents à chaque fois,
  refus d'écraser un `.env`, refus des réponses invalides, et valeurs lues intactes par Docker Compose
  (un `$Essai` dans le mot de passe disparaîtrait sans guillemets simples).
- En CI (tâche `deploiement`) : ces tests, la validité du `Caddyfile`, puis un démarrage réel de la pile en HTTP
  sur le port 8080, `check --deploy` dans le conteneur, Redis persistant, et le volume des fichiers (à `mathnexus`
  en 700, fichier écrit en 600 et toujours là après un redémarrage, invisible pour Caddy).

Lancer en local (Docker et `sshd` facultatifs : les tests qui en ont besoin sont sautés sans eux) :
`python -m pytest deploiement/tests`.
