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

## 6. Déploiement automatique (lot 1d)

Après la fusion d'une PR dans `main` et une CI **entièrement** verte, GitHub Actions se connecte au serveur et
lance `deployer <commit>`. La clé qu'il utilise ne peut lancer **que** `/usr/local/sbin/mathnexus-deployer`
(copie de `deploiement/serveur/deployer.sh`, propriété de root), qui :

1. refuse tout commit qui n'est pas dans `main` (même volée, la clé ne met en service que du code fusionné) ;
2. copie la base (`pg_dump`) dans `~/.mathnexus-deploiement/sauvegardes/` (5 dernières gardées, lisibles par
   toi seul) **avant** de toucher à quoi que ce soit ;
3. passe le dépôt sur ce commit, reconstruit et attend que tout soit « healthy » (`docker compose up --wait`) ;
4. vérifie que `https://…/api/auth/session/` et `https://…/` répondent ;
5. si 3 ou 4 échoue : remet **automatiquement** la version d'avant, et la tâche GitHub échoue (tu reçois le mail
   de GitHub). La base, elle, n'est jamais restaurée automatiquement (voir 6.6).

Mise en place, une seule fois. Les commandes `bat` sont sur ton PC (invite de commandes), les autres sur le
serveur (`ssh mathnexus`).

### 6.1 Mettre le serveur sur la version du lot 1d

```bash
cd ~/mathnexus-plateforme
git pull && docker compose up -d --build      # la dernière fois à la main
```

### 6.2 Fabriquer la clé de GitHub (sur ton PC)

```bat
ssh-keygen -t ed25519 -N "" -C "github-actions" -f %USERPROFILE%\.ssh\mathnexus_github
scp %USERPROFILE%\.ssh\mathnexus_github.pub mathnexus:cle_github.pub
```

### 6.3 L'installer, limitée (sur le serveur)

```bash
cd ~/mathnexus-plateforme
sudo bash deploiement/serveur/06_deploiement.sh ~/cle_github.pub
```

Le script affiche une ligne `SERVEUR_KNOWN_HOSTS` (l'adresse du serveur et sa clé d'hôte) et l'empreinte
`SHA256:…` du serveur. Compare cette empreinte avec celle que ton PC a acceptée lors de ta première connexion :
`ssh-keygen -l -F 77.216.190.153 -f %USERPROFILE%\.ssh\known_hosts`. Elles doivent être identiques.

### 6.4 Les réglages de GitHub (navigateur)

Dépôt → **Settings → Environments → New environment** `production` :

- **Deployment branches and tags** : « Selected branches and tags » → ajouter `main` ;
- **Environment secrets** :
  - `SERVEUR_CLE_SSH` : la clé **privée**. Ouvre-la avec `notepad %USERPROFILE%\.ssh\mathnexus_github`, puis
    copie **tout**, y compris les lignes `-----BEGIN…` et `-----END…` ;
  - `SERVEUR_KNOWN_HOSTS` : la ligne affichée en 6.3 ;
- **Environment variables** : `SERVEUR_HOTE` = `77.216.190.153`, `URL_SITE` = `https://77-216-190-153.sslip.io`
  (sans `/` final ; à changer au lot 1f pour `https://app.<domaine>`).

Ensuite, efface la clé privée de ton PC : elle ne doit vivre que dans GitHub.

```bat
del %USERPROFILE%\.ssh\mathnexus_github
```

Pour en changer un jour, il suffit de refaire 6.2 à 6.4 : l'ancienne clé est remplacée.

### 6.5 Premier déploiement, à la main, puis activation

Onglet **Actions → Déploiement → Run workflow**, branche `main`, action `deployer`. La tâche doit finir en vert.
Ensuite, sur le serveur : `sudo bash deploiement/serveur/verifier_serveur.sh` → « Tout est bon. ».

Puis **Settings → Secrets and variables → Actions → Variables** (onglet du dépôt) : `DEPLOIEMENT_ACTIF` = `oui`.
À partir de là, chaque fusion dans `main` déploie toute seule.

**Essai du retour en arrière**, après la prochaine fusion (il faut deux versions déployées) :
Actions → Déploiement → `revenir`. `mathnexus-deployer etat` montre alors l'ancienne version en service. Relance
ensuite `deployer` pour remettre la dernière.

### 6.6 Si une migration a abîmé la base

Le retour automatique remet le **code**, pas la base, parce que restaurer effacerait tout ce qui a été écrit
depuis. En dernier recours, avec la copie faite juste avant le déploiement :

```bash
cd ~/mathnexus-plateforme
ls -t ~/.mathnexus-deploiement/sauvegardes/        # la plus récente en premier
docker compose stop api web                        # plus personne n'écrit
docker compose exec -T db pg_restore -U mathnexus -d mathnexus --clean --if-exists --single-transaction \
    < ~/.mathnexus-deploiement/sauvegardes/avant-<date>-<commit>.dump
docker compose start api web
```

Ces copies restent sur le serveur (Auto Backup de Contabo compris) : la sauvegarde externe chiffrée arrive au
lot 1e.

### 6.7 Si `deployer.sh` change

Le script installé n'est **jamais** mis à jour par un déploiement : sinon, un commit pourrait changer ce que
la clé de GitHub a le droit de faire. Après la fusion d'une PR qui le modifie, `verifier_serveur.sh` le
signale ; relance alors 6.3 avec la même clé publique (`~/cle_github.pub`).

## Au quotidien

```bash
cd ~/mathnexus-plateforme
mathnexus-deployer etat                      # version en service, précédente, derniers déploiements
docker compose logs --tail 100 api           # journaux (10 Mo × 3 fichiers au plus par service)
docker compose exec api python manage.py <commande>
docker compose down                          # arrêter SANS effacer les données
journalctl -t mathnexus-deploiement          # journal des déploiements
```

Mettre à jour se fait par GitHub Actions (section 6). À la main, sur le serveur :
`git fetch && mathnexus-deployer deployer $(git rev-parse origin/main)`. Le dépôt du serveur est « détaché »
sur le commit en service : `git pull` n'y marche plus, et c'est voulu.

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

- `test_deployer.py` lance le vrai `deployer.sh` sur un vrai dépôt git (avec une origine qui joue GitHub), avec de
  faux `docker` et `curl` : refus de toute autre demande, d'un identifiant mal formé, d'un commit hors de `main`
  ou d'un dépôt retouché à la main ; copie de la base avant tout changement (600/700, 5 gardées) ; retour
  automatique si la construction échoue ou si le site ne répond pas ; `revenir` ; verrou ; `etat` sans secret.
- `test_cle_deploiement.py` lance `06_deploiement.sh`, puis démarre un **vrai sshd** (configuration de production)
  : avec la clé de GitHub, une commande, une session sans commande, un terminal ou une traversée du serveur
  (`-W`) ne mènent qu'au script forcé, ou sont refusés.
- `test_workflows.py` : déploiement seulement après les trois tâches de la CI, sur un push dans `main`, une fois
  activé ; droits en lecture ; environnement `production` ; empreinte du serveur épinglée ; clé effacée du
  runner. La syntaxe des workflows est vérifiée par actionlint en CI.

Lancer en local (Docker et `sshd` facultatifs : les tests qui en ont besoin sont sautés sans eux) :
`python -m pytest deploiement/tests`.
