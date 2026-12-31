# Mise en service du serveur de production (lots 1b à 1f)

Serveur : Contabo Cloud VPS 4, Ubuntu 24.04, compte `ubuntu` (connexion par clé ed25519 déjà en place).
Pile : `docker-compose.yml` à la racine (PostgreSQL 16, Redis, API Django, Caddy qui sert le front et le HTTPS).

Depuis la bascule (lot 1f, section 8), ce serveur **est la production**, sur `https://app.<domaine>` ; les projets
Vercel sont en pause.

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

Ces copies restent sur le serveur (Auto Backup de Contabo compris) ; la sauvegarde externe chiffrée de chaque
nuit est en section 7.

### 6.7 Si `deployer.sh` change

Le script installé n'est **jamais** mis à jour par un déploiement : sinon, un commit pourrait changer ce que
la clé de GitHub a le droit de faire. Après la fusion d'une PR qui le modifie, `verifier_serveur.sh` le
signale ; relance alors 6.3 avec la même clé publique (`~/cle_github.pub`).

## 7. Sauvegarde chiffrée vers Backblaze B2 (lot 1e)

Chaque nuit à 03 h 30, `mathnexus-sauvegarder` copie la base (`pg_dump`) et le volume `fichiers` (photos de copies,
sujets), les **chiffre au vol** avec [age](https://age-encryption.org) pour ta clé **publique**, et les envoie dans
B2 : `quotidien/<date>/` (gardé 14 jours) et, le 1er du mois, `mensuel/<date>/` (gardé 12 mois). Chaque envoi
comprend `base.dump.age`, `fichiers.tar.age` et `manifeste.json` (date, version du code, taille et empreinte
SHA-256 de chaque fichier ; aucune donnée d'élève).

Trois protections, chacune contre un risque différent :

| Risque | Protection |
| --- | --- |
| Quelqu'un lit les sauvegardes (B2 ou serveur piraté) | Chiffrées pour ta clé publique ; la clé **privée** n'existe que chez toi |
| Un intrus sur le serveur efface les sauvegardes | Object Lock en mode *compliance* : aucune clé ne peut effacer une copie avant 14 jours |
| Les copies s'accumulent | Règles de cycle de vie de B2 : c'est B2 qui efface, pas le serveur |

### 7.1 Ta clé de chiffrement (sur ton PC, invite de commandes)

```bat
winget install --id FiloSottile.age
:: fermer et rouvrir l'invite de commandes, puis :
mkdir "%USERPROFILE%\mathnexus"
age-keygen -o "%USERPROFILE%\mathnexus\cle-sauvegarde.txt"
age-keygen -y "%USERPROFILE%\mathnexus\cle-sauvegarde.txt" > "%USERPROFILE%\mathnexus\cle_age.pub"
scp "%USERPROFILE%\mathnexus\cle_age.pub" mathnexus:
```

`cle-sauvegarde.txt` est la clé **privée** : **sans elle, aucune sauvegarde ne peut être relue**, par personne.
Garde-en trois exemplaires : ton PC, une clé USB rangée ailleurs, et la ligne `AGE-SECRET-KEY-1…` recopiée sur
papier (ou dans un gestionnaire de mots de passe). Jamais sur le serveur, jamais dans git, jamais dans un
dossier synchronisé avec un cloud. `cle_age.pub` (une ligne `age1…`) est publique : elle ne sert qu'à chiffrer.

### 7.2 Le compartiment B2 (navigateur, site de Backblaze)

Les libellés du site sont en anglais et peuvent changer un peu.

1. **Buckets → Create a Bucket** : nom unique, par exemple `mathnexus-sauvegardes-` suivi de 4 lettres au
   hasard ; *Files in Bucket* : **Private** ; *Object Lock* : **Enable**.
2. Dans le compartiment, **Object Lock → Default retention** : mode **Compliance**, **14 jours**.
   (*Compliance* : même toi, tu ne pourras pas effacer une copie avant 14 jours. C'est voulu.)
3. **Lifecycle Settings → Use custom lifecycle rules**, deux règles :

   | File path (prefix) | Days till hide | Days till delete |
   | --- | --- | --- |
   | `quotidien/` | 14 | 1 |
   | `mensuel/` | 365 | 1 |

4. **Application Keys → Add a New Application Key** : nom `mathnexus-serveur` ; accès **à ce compartiment
   seulement** ; *Type of Access* : **Read and Write** ; pas de préfixe. Le site montre une seule fois le `keyID`
   et l'`applicationKey` : garde la fenêtre ouverte pour 7.3 (inutile de les noter ailleurs).

Coût : les 10 premiers Go sont gratuits ; au-delà, 6,95 $ par To et par mois (prix du 04/12/2026).

### 7.3 Installer sur le serveur

```bash
ssh mathnexus
cd ~/mathnexus-plateforme
sudo bash deploiement/serveur/07_sauvegarde.sh ~/cle_age.pub
#   nom du compartiment, keyID, applicationKey (rien ne s'affiche pendant la frappe)
rm ~/cle_age.pub
```

Si le collage ne marche pas dans le terminal : écris les trois réponses (compartiment, keyID, applicationKey) dans
`%USERPROFILE%\mathnexus\b2.txt` avec le Bloc-notes, puis depuis le PC
`ssh mathnexus "cd mathnexus-plateforme && sudo bash deploiement/serveur/07_sauvegarde.sh ~/cle_age.pub" < "%USERPROFILE%\mathnexus\b2.txt"`,
et efface `b2.txt` ensuite. Pas de `winget` (Windows 10) : télécharger `age-v1.3.2-windows-amd64.zip` depuis
github.com/FiloSottile/age/releases, puis utiliser `age\age-keygen.exe`.

Le script installe `age` et `rclone`, `mathnexus-sauvegarder` et `mathnexus-restaurer` (root), les réglages dans
`/etc/mathnexus-sauvegarde` (root, 700 ; fichiers en 600) et la minuterie. Il refuse une clé privée.

### 7.4 Première sauvegarde

```bash
sudo systemctl start mathnexus-sauvegarde          # attend la fin (quelques secondes à quelques minutes)
journalctl -u mathnexus-sauvegarde -n 30 --no-pager  # … « Terminé : <date> »
systemctl list-timers mathnexus-sauvegarde         # prochain passage
sudo mathnexus-restaurer liste                     # ce qu'il y a dans B2
```

Ensuite, `sudo bash deploiement/serveur/verifier_serveur.sh` contrôle chaque jour la section « Sauvegarde » :
scripts à jour, réglages en 600, aucune clé privée sur le serveur, minuterie active, dernière réussite de moins
de 26 h.

### 7.5 Essai de restauration complet

À faire maintenant, puis à chaque changement de la base ou des scripts, et au moins une fois par trimestre.
L'essai remonte la sauvegarde dans une pile Docker **à part** (`mathnexus-essai` : base, Redis et API, sans
Caddy, donc sans aucun port ouvert), contrôle, compare avec la production, puis efface la pile d'essai. La
production n'est pas touchée.

```bash
# sur le serveur : télécharger (les fichiers restent chiffrés ; leurs empreintes sont vérifiées)
sudo mathnexus-restaurer liste
sudo mathnexus-restaurer telecharger quotidien/<date>
```

```bat
:: sur ton PC : la clé privée part par le tuyau SSH, elle n'est jamais écrite sur le serveur
ssh mathnexus "mathnexus-restaurer essai <date>" < "%USERPROFILE%\mathnexus\cle-sauvegarde.txt"
```

L'essai réussit si : la clé correspond à la sauvegarde ; `pg_restore` passe sans erreur ; les fichiers sont
extraits ; l'API démarre et répond (contrôle de santé) ; aucune migration n'est en attente ; chaque photo et
chaque sujet retrouve son fichier avec la bonne taille (`manage.py verifier_fichiers`). Il affiche le nombre de
lignes par table, production et essai côte à côte (un écart signale seulement ce qui a été écrit depuis la
sauvegarde). Il se termine par « ESSAI RÉUSSI » et s'ajoute à `~/restauration/essais.log`. Recopie le résultat
dans `deploiement/ESSAIS_RESTAURATION.md`.

### 7.6 Si le serveur est perdu (reprise sur un serveur neuf)

1. Nouveau serveur : sections 1 à 3 (clé GitHub, scripts 01 à 04, `05_env.sh`), **sans** la section 4
   (ne pas démarrer la pile : la base doit rester vide).
2. `scp` de `cle_age.pub`, puis 7.3 avec le même compartiment et une **nouvelle** clé d'application B2
   (supprime l'ancienne sur le site de B2 : elle était sur le serveur perdu).
3. `sudo mathnexus-restaurer telecharger quotidien/<date la plus récente>`.
4. Depuis ton PC : `ssh mathnexus "mathnexus-restaurer reprise <date>" < "%USERPROFILE%\mathnexus\cle-sauvegarde.txt"`.
   `reprise` refuse de tourner si la pile de production existe déjà : elle ne peut rien écraser.
5. Section 5 (vérifier), puis section 6 (déploiement automatique, nouvelle empreinte du serveur dans GitHub).

### 7.7 Si la base de CE serveur est abîmée

D'abord la copie faite avant le dernier déploiement (6.6). Remplacer la base d'un serveur en service par une
sauvegarde B2 n'est **pas automatisé**, exprès : tout ce qui a été écrit depuis la date choisie est perdu.
Si c'est vraiment nécessaire, dans cet ordre, en relisant chaque commande :

```bash
cd ~/mathnexus-plateforme
# 1. choisir la date : essai complet (7.5) de la sauvegarde visée
# 2. arrêter la plateforme, SANS -v (les volumes restent)
docker compose down
# 3. mettre l'ancienne base et les anciens fichiers de côté, et vérifier que les deux archives ne sont pas vides
for v in donnees_pg fichiers; do
  docker run --rm -v mathnexus-plateforme_$v:/v:ro -v "$HOME":/c alpine tar -C /v -cf /c/ancien-$v.tar .
done
ls -lh ~/ancien-*.tar
# 4. seulement alors, effacer ces deux volumes, puis 7.6 étapes 3 et 4 (reprise)
docker volume rm mathnexus-plateforme_donnees_pg mathnexus-plateforme_fichiers
```

### 7.8 Si `sauvegarder.sh` ou `restaurer.sh` change

Comme `deployer.sh`, les scripts installés ne sont jamais mis à jour par un déploiement. Après la fusion d'une PR
qui les modifie, `verifier_serveur.sh` le signale : relance `sudo bash deploiement/serveur/07_sauvegarde.sh
~/cle_age.pub` (renvoie d'abord `cle_age.pub` par `scp` ; les réglages B2 sont gardés).

## 8. Bascule : le domaine, puis la base de Vercel (lot 1f)

Tout se fait sans sudo, depuis le dossier du dépôt, avec `deploiement/serveur/bascule.sh`. Chaque action prend le
même verrou que le déploiement automatique (jamais les deux en même temps) et s'ajoute à
`~/.mathnexus-bascule/journal.log`.

**Le plus court** : le DNS (8.1) et l'adresse de Neon prête (8.4), puis une seule ligne sur le serveur :

```bash
cd ~/mathnexus-plateforme && git fetch && mathnexus-deployer deployer $(git rev-parse origin/main) \
  && bash deploiement/serveur/bascule.sh tout app.<domaine>
```

`tout` enchaîne 8.2, 8.3, 8.4 et 8.5 (la copie seulement si « Données réelles : oui »), lance une sauvegarde,
télécharge la copie, passe `verifier_serveur.sh`, et affiche la commande d'essai de restauration à lancer depuis le
PC (7.5). Chaque étape déjà réussie est sautée : après une panne, on relance la même ligne.

### 8.1 Le DNS (site d'OVH)

Zone DNS du domaine : un enregistrement **A** `app` → l'IP du serveur, TTL court (3600 ou moins). **Aucun AAAA**
pour `app` (Let's Encrypt essaierait d'abord l'IPv6, qui n'est pas ce serveur). Attendre quelques minutes.

### 8.2 Passer au domaine

```bash
bash deploiement/serveur/bascule.sh domaine app.<domaine>
```

Le script vérifie que le DNS donne l'IP du serveur (et aucune IPv6), garde l'ancien `.env` dans
`~/.mathnexus-bascule/`, change `DOMAINE`, `DJANGO_ALLOWED_HOSTS` et `DJANGO_CSRF_TRUSTED_ORIGINS`, redémarre, attend
le certificat et vérifie le site en HTTPS. Sinon, il remet l'ancien `.env`. L'adresse sslip.io ne sert plus.
Ensuite, sur GitHub (Settings → Environments → production) : variable `URL_SITE` = `https://app.<domaine>`.
`SERVEUR_HOTE` et `SERVEUR_KNOWN_HOSTS` ne changent pas : GitHub joint le serveur par son IP.

### 8.3 Le scénario V1 sur le domaine

```bash
bash deploiement/serveur/bascule.sh essai-v1
```

Joue `frontend/e2e/v1.mjs` (devoir chronométré, copie avec photo, correction au stylo, suivi, bilan parent, mot de
passe provisoire, carnet d'erreurs) sur `https://app.<domaine>`, dans un navigateur lancé par un conteneur
jetable (image Playwright de la version du dépôt). Les comptes d'essai sont créés juste avant (mots de passe au
hasard, jamais affichés) et **effacés juste après, même en cas d'échec**, avec leurs devoirs et leurs photos.
Refusé si la base contient des données réelles : à faire **avant** la copie (8.5).

### 8.4 Ce que contient la base de Vercel

L'adresse de la base : Vercel → onglet **Storage** → `mathnexus` → **Open in Neon** → **Connect** → décocher
« Connection pooling » → copier l'adresse (`postgresql://…neon.tech/neondb?sslmode=require`).

```bash
bash deploiement/serveur/bascule.sh bilan     # coller l'adresse (clic droit) : rien ne s'affiche
```

Lecture seule : nombres de lignes et verdict « Données réelles : oui (…) » ou « non ». L'adresse ne passe ni par la
ligne de commande ni par un fichier du serveur.

### 8.5 Copier la base de Vercel (si « Données réelles : oui »)

```bash
bash deploiement/serveur/bascule.sh copier    # même adresse
```

Dans l'ordre : copie de sécurité de la base **et** des fichiers du serveur (`~/.mathnexus-bascule/avant-copie-<date>`),
export de Neon (`exporter_base` : indépendant des versions de PostgreSQL ; les photos et sujets de l'ancienne
colonne `donnees` de Vercel, que le code ne connaît plus, y sont ajoutés en SQL brut), site arrêté, import en
**une seule transaction** (`importer_base --remplacer`, qui range ces photos et sujets sur le disque ; au moindre
échec, base et fichiers du serveur sont remis tels quels), `verifier_fichiers`, mêmes nombres de lignes que Neon,
redémarrage, site vérifié. Tout le monde se reconnecte une fois (les sessions ne sont pas copiées). Puis une
sauvegarde et un essai de restauration (7.4 et 7.5).

## 9. Surveillance (lot 1g)

Quatre gestes, une seule fois. Rien n'est obligatoire pour que le site marche : sans eux, la surveillance
reste simplement éteinte.

1. **Mises à jour de sécurité** (serveur) : `sudo bash deploiement/serveur/08_mises_a_jour.sh`. Attendu :
   « Mises à jour de sécurité automatiques en service ». `verifier_serveur.sh` gagne une section « Mises à
   jour de sécurité automatiques ».
2. **Moniteur de disponibilité** (navigateur, offre gratuite d'UptimeRobot ou équivalent) : un moniteur
   « HTTP(s) – Keyword » sur `https://app.mathnexus.net/api/sante/`, mot-clé `"etat":"ok"`, toutes les 5 minutes,
   alerte par courriel (et l'application mobile si tu veux). `/api/sante/` répond 503 si la base, le cache ou
   la place sur le disque (moins de 1 Gio) a un problème, et ne dit jamais pourquoi à l'extérieur.
3. **Suivi des erreurs** (navigateur, offre gratuite de Sentry) : projet « Django », copier l'adresse DSN, puis
   sur le serveur `nano ~/mathnexus-plateforme/.env` → `SENTRY_DSN=<adresse>` et
   `docker compose up -d api`. Les erreurs du serveur et celles du navigateur des élèves (reçues par
   `/api/erreurs-client/`) y arrivent, sans cookie, corps de requête, paramètre d'adresse ni téléphone.
4. **Dependabot** (GitHub) : Settings → Code security → activer « Dependabot alerts » et « Dependabot security
   updates ». Les mises à jour hebdomadaires (`.github/dependabot.yml`) arrivent en PR, jamais fusionnées seules.

Chaque déploiement vérifie aussi `/api/sante/` vu d'Internet (`deployer.yml`).

## 10. Lancer le pilote (lot 2)

1. **Compte de l'élève du parcours prépa** (site, compte admin) : Classes → « Parcours prépa » → Gérer →
   Importer une liste : « Prénom ; Nom ; Téléphone ; Téléphone du parent ». Le mot de passe provisoire s'affiche
   une seule fois (bouton WhatsApp pour l'envoyer) ; il sera changé à la première connexion.
2. **Historique de l'ancienne application prépa** (Supabase) : le projet Supabase de l'ancienne application est en
   pause. Le rouvrir (Restore), puis Table Editor → la table des évaluations → Export → CSV. Colonnes attendues
   (noms de Supabase reconnus) : date (`created_at`), titre (`title`), note (`score`), note sur (`max_score`,
   20 par défaut), commentaire (`feedback`, facultatif). Envoyer le fichier sur le serveur
   (`scp export.csv mathnexus:~/`), puis :
   ```bash
   cd ~/mathnexus-plateforme
   docker compose cp ~/export.csv api:/tmp/export.csv
   docker compose exec api python manage.py importer_historique_prepa /tmp/export.csv --telephone <tél. élève> --groupe <id de la classe>
   ```
   Attendu : la liste des évaluations et « À blanc : rien n'est écrit ». Relancer avec `--appliquer` :
   « Fait : N devoir(s) créé(s) ». Elles apparaissent dans la fiche de l'élève (devoirs corrigés). Relancer ne crée
   pas de doublon. Ensuite seulement, arrêter l'ancienne application. L'identifiant de la classe est dans
   l'adresse de sa page prof (`/prof/<id>`).
3. **Code de la Terminale S2** : Classes → « Envoyer le code (WhatsApp) » (message avec le lien d'inscription déjà
   rempli) ou « Fiche à imprimer » (`/guide?code=…`, une page pour les élèves et les parents).
4. Valider les inscriptions au fil de l'eau (Comptes) ; noter les retours des premières semaines dans le CLAUDE.md.

## 11. Celery (lot 6)

Rien à faire : les conteneurs `worker` et `beat` démarrent avec le reste à chaque déploiement (même image que
l'API). Tâches planifiées : préparation des carnets à 02 h 10, ménage à 02 h 40 (avant la sauvegarde de 03 h 35),
rappels à 06 h 30. Leur journal : admin Django (`/gestion/`) → « Passages d'une tâche » ;
`docker compose logs --tail 50 worker beat`. `verifier_serveur.sh` contrôle que les deux tournent.

## 12. Vidéos Bunny Stream (lot 7, désactivées par défaut)

À quoi ça sert : mettre des vidéos de cours dans les étapes d'un parcours, sans passer par le serveur. Sans vidéo à
publier, rien à faire. Coût (page des prix de Bunny lue le 22/12/2026) : 1 $ par mois au minimum, encodage standard
gratuit, stockage 0,01 $/Go, diffusion vers l'Afrique 0,06 $/Go (réseau standard) ou 0,005 $/Go (réseau « Volume »).
Essai gratuit de 14 jours sans carte : l'ouvrir quand la première vidéo est prête.

1. Crée un compte sur bunny.net, puis **Stream → Add Video Library** (région Europe).
2. **Security** de la bibliothèque : dans « Allowed domains », mets `app.mathnexus.net` (sans `https://`), puis active
   « Embed view token authentication ».
3. Garde deux pages ouvertes : **API** (« Video Library ID » et clé API) et **Security** (carte « Token authentication
   key » ; son champ s'appelle aussi « API key », mais **c'est une autre clé**).
4. Sur le serveur : `cd ~/mathnexus-plateforme && bash deploiement/serveur/09_bunny.sh` (sans sudo). Le script demande
   les trois valeurs (les clés ne s'affichent pas), vérifie la clé API auprès de Bunny, écrit le `.env` et relance
   l'application. En cas de refus, rien n'est changé.
5. Dans l'application, **Vidéos** (admin) : la page propose « Ajouter une vidéo ». Envoie un petit fichier :
   l'état passe « Envoi » → « Encodage… » → « Prête » (quelques minutes). Copie la ligne
   `<div data-composant="video" data-video="…">` dans le contenu du parcours (moteur, lot M6) : l'élève voit le
   lecteur dans l'étape.

## 13. Double authentification (lot 5)

1. Connecte-toi en admin, bouton **Sécurité** en haut : active la double authentification avec ton application
   (Google Authenticator, Aegis…). Note les 8 codes de secours sur papier.
2. Déconnecte-toi puis reconnecte-toi : après le mot de passe, l'écran « Code de vérification » apparaît.
3. Quand c'est bon (et que chaque prof l'a activée), mets `TOTP_OBLIGATOIRE=1` dans `.env`, puis
   `docker compose up -d api`. Un prof sans double authentification est alors envoyé sur la page Sécurité.
4. Téléphone et codes perdus : `docker compose exec api python manage.py reinitialiser_totp <téléphone ou identifiant>`.

## 14. Le hibou (IA, lot 51, éteint par défaut)

1. **Crédits** : l'abonnement Claude Max donne chaque mois des crédits pour l'API (perdus s'ils ne servent pas). Sur
   claude.ai, dans un navigateur : Settings › Billing › « API credits » › « Link organization ».
2. **Clé** : sur platform.claude.com, page « API keys », crée la clé `mathnexus-hibou` (« Ailleurs », portée : espace de travail « Default »). Ne la colle nulle part ailleurs.
3. **Serveur** : `cd ~/mathnexus-plateforme && bash deploiement/serveur/10_hibou.sh` (sans sudo). Le script demande la clé
   (rien ne s'affiche) et le modèle, fait un vrai essai, écrit le `.env` et relance l'application. En cas de refus, rien
   n'est changé.
4. **Essai** : pose une trentaine de vraies questions depuis « Mes études ». Ensuite seulement, note l'accord écrit des
   parents dans Administration › Élèves : sans lui, un élève n'écrit qu'au prof.

Éteindre tout de suite : `bash deploiement/serveur/10_hibou.sh eteindre` (la clé est gardée).

## Au quotidien

```bash
cd ~/mathnexus-plateforme
mathnexus-deployer etat                      # version en service, précédente, derniers déploiements
docker compose logs --tail 100 api           # journaux (10 Mo × 3 fichiers au plus par service)
docker compose exec api python manage.py <commande>
docker compose down                          # arrêter SANS effacer les données
journalctl -t mathnexus-deploiement          # journal des déploiements
journalctl -u mathnexus-sauvegarde -n 30     # sauvegardes de la nuit (section 7)
sudo mathnexus-restaurer liste               # sauvegardes présentes dans B2
```

Mettre à jour se fait par GitHub Actions (section 6). À la main, sur le serveur :
`git fetch && mathnexus-deployer deployer $(git rev-parse origin/main)`. Le dépôt du serveur est « détaché »
sur le commit en service : `git pull` n'y marche plus, et c'est voulu.

`docker compose down -v` **efface les volumes** (base, Redis, fichiers des devoirs, certificats) : jamais en production.

Les photos de copies et les sujets joints sont dans le volume `fichiers` (`/app/fichiers` dans le conteneur
`api`, seul à le monter) ; `docker compose exec api python manage.py verifier_fichiers` contrôle que chaque photo
et chaque sujet a le sien. Place prise :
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
- `test_sauvegarder.py` lance le vrai `sauvegarder.sh` avec le vrai `age` et de faux `docker` et `rclone` : ce
  qui part dans « B2 » se déchiffre avec la clé privée et redonne la base et les fichiers ; rien en clair n'est
  envoyé ni laissé sur le disque ; manifeste et empreintes ; `mensuel/` le 1er ; refus d'une clé privée sur le
  serveur, d'une clé publique invalide, d'un manque de place ; échec net si `pg_dump`, `tar`, l'envoi ou sa
  vérification échouent ; jamais d'autre action que `copy` et `check` ; verrou.
- `test_installation_sauvegarde.py` : `07_sauvegarde.sh` (droits 700/600, clé B2 jamais affichée, refus d'une clé
  privée, rejouable sans écraser les réglages) et les unités systemd (`systemd-analyze verify`).
- `test_restaurer.py` : `restaurer.sh` télécharge et vérifie les empreintes, refuse une copie abîmée ou une autre
  clé ; l'essai restaure dans l'ordre (base vide → `pg_restore` → fichiers → API → contrôles), sans jamais
  démarrer Caddy, et efface la pile d'essai même en cas d'échec ; la clé privée n'est écrite nulle part ;
  `reprise` refuse si la production existe déjà.
- En CI, après le démarrage de la pile : vraie sauvegarde (vrais `pg_dump`, `age`, `rclone` vers un dossier local
  qui joue B2), `liste`, `telecharger`, refus d'une autre clé, puis vrai essai de restauration : la pile d'essai a
  le même fichier et les mêmes lignes que la production.
- `test_bascule.py` lance le vrai `bascule.sh` avec de faux `docker`, `curl`, `getent`, `sudo`, `systemctl` et
  `mathnexus-restaurer` : refus d'un nom invalide, d'un DNS qui ne donne pas l'IP du serveur ou qui a une IPv6 ;
  `.env` changé ligne à ligne (secrets intacts, 600, copie gardée), remis si le site ne répond pas ; scénario V1
  avec des mots de passe jamais affichés ni passés en ligne de commande, comptes effacés même en cas d'échec ;
  adresse de Neon refusée si ce n'est pas Neon, jamais en ligne de commande ; copie dans l'ordre (copie de sécurité
  avant d'arrêter le site, fichiers d'avant remis si l'import échoue), échec net si `verifier_fichiers` échoue ou
  si les nombres de lignes diffèrent ; `tout` dans l'ordre, étapes faites sautées à la relance, pas de copie sans
  données réelles, arrêt au premier échec (scénario, sauvegarde, vérification).
- `test_workflows.py` : déploiement seulement après les trois tâches de la CI, sur un push dans `main`, une fois
  activé ; droits en lecture ; environnement `production` ; empreinte du serveur épinglée ; clé effacée du
  runner. La syntaxe des workflows est vérifiée par actionlint en CI.

Lancer en local (Docker et `sshd` facultatifs : les tests qui en ont besoin sont sautés sans eux) :
`python -m pytest deploiement/tests`.
