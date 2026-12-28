# Homelab Dashboard

Dashboard perso auto-hébergé sur un Dell OptiPlex (Ubuntu, 8 Go RAM), accessible via Tailscale : tâches, sport (Garmin), pipeline business, finances, projets dev.

## Architecture

```
Téléphone / PC ──Tailscale Serve (HTTPS)──► OptiPlex
                               │
                          web (Caddy + front React buildé)  127.0.0.1:80
                               │ /api/*
                          api (FastAPI) ──── db (PostgreSQL)
                                                 ▲
                          worker (même image) ───┘  synchro Garmin + GitHub (1 h)
```

| Service | Rôle | Limite RAM |
|---|---|---|
| `web` | Caddy : sert le front, proxy `/api` | 128 Mo |
| `api` | FastAPI : REST tâches / sport / leads / finances / projets | 256 Mo |
| `worker` | APScheduler : synchro Garmin + GitHub | 384 Mo |
| `db` | PostgreSQL 16 | 512 Mo |
| `backup` | `pg_dump` chaque nuit dans `./backups` (14 jours) | 64 Mo |

## Démarrage (prod ou test local complet)

```bash
cp .env.example .env    # puis remplir les valeurs
docker compose up -d --build
```

- Dashboard : http://localhost (ou `https://<machine>.<tailnet>.ts.net` via Tailscale Serve)
- Doc API : http://localhost/api/docs

## Déploiement sur l'OptiPlex (Ubuntu, 24/24)

**Ce qui garantit le 24/24**

- `restart: unless-stopped` + Docker activé au boot : tout redémarre seul après un crash, un reboot ou une coupure (avec « AC Recovery = Power On » dans le BIOS).
- Healthchecks sur tous les services ; le worker écrit un heartbeat chaque minute.
- API et worker attendent Postgres au démarrage au lieu de planter.
- Conteneurs en `Europe/Paris` (`tzdata`) : les journées Garmin changent à minuit heure de Paris.
- Logs limités (3 × 10 Mo par conteneur, journald 200 Mo) : le disque ne se remplit pas.
- Sauvegarde de la base chaque nuit à 3 h, gardée 14 jours.
- Veille désactivée, mises à jour de sécurité Ubuntu automatiques.

**Première installation**

```bash
# Sur le PC : pousser le repo sur GitHub (public = clonable sans authentification)
git remote add origin https://github.com/mangnluis/homelab-dashboard.git
git push -u origin main

# Sur l'OptiPlex
git clone https://github.com/mangnluis/homelab-dashboard.git ~/homelab-dashboard
cd ~/homelab-dashboard
sudo bash deploy/install-ubuntu.sh    # Docker, Tailscale, SSH, .env, démarrage
bash deploy/garmin-login.sh           # connexion Garmin (une fois)
```

**Accès téléphone et PC, 24/24**

1. Tailscale installé et connecté au même compte sur l'OptiPlex, le téléphone et le PC.
2. Sur l'OptiPlex : `sudo bash deploy/enable-https.sh` → affiche `https://<machine>.<tailnet>.ts.net`.
3. Téléphone : ouvrir cette adresse puis « Ajouter à l'écran d'accueil » (l'app s'ouvre sans barre de navigateur). Activer le VPN Tailscale « toujours actif » (Android) ou « Connect on demand » (iOS).
4. PC : épingler l'adresse (Chrome/Edge : « Installer l'application »).

Le port 80 n'écoute que sur `127.0.0.1` (`WEB_BIND` dans `.env`) : l'API n'a pas d'authentification, elle n'est donc pas exposée au réseau local. Tailscale Serve est le seul accès depuis l'extérieur de la machine. `WEB_BIND=0.0.0.0` rouvre le port à tout le réseau local (déconseillé).

**Reprendre les données du PC** : `export-data.cmd` sur le PC, puis
`scp backups\pc-export.dump louis@optiplex:~/homelab-dashboard/backups/` et
`bash deploy/restore.sh backups/pc-export.dump` sur le serveur.

**Au quotidien**

| Action | Commande (sur le serveur) |
|---|---|
| Mettre à jour après un `git push` | `bash deploy/update.sh` |
| Sauvegarde immédiate | `bash deploy/backup.sh` |
| Restaurer | `bash deploy/restore.sh backups/<fichier>.dump` |
| État / logs | `docker compose ps` · `docker compose logs -f worker` |

## Dev local (hot reload)

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db api
cd front && npm install && npm run dev
```

Front sur http://localhost:5173, API sur http://localhost:8000/docs.

## Modules

| Onglet | Contenu |
|---|---|
| **Accueil** | Carte 3D de la ville (MapLibre + OpenFreeMap, position arrondie à ~1 km, Paris par défaut), briefing (météo en une phrase, alerte pluie vers 20-21 h si une séance de salle est prévue), bande météo des 12 prochaines heures, carte météo 7 jours avec verdict rando du week-end, tâches, actions business dues, projets dev, patrimoine |
| **Santé** | Training Readiness + facteurs, insights auto, calendrier annuel façon GitHub (vue Forme ou Salle, séries en cours et record), sommeil (score, phases, régularité, dette, effet des séances du soir), horloge du sommeil (coucher → lever sur 30 nuits, médiane, plage cible), VFC vs plage habituelle, FC repos, Body Battery, SpO2, charge (aiguë/chronique, ratio, zones cardio, training effect), course (VO2 max, prédictions, records, endurance/hill score, âge physique), activité (pas, minutes intensives OMS), salle, rando |
| **Business** | Pipeline de leads (statuts, prochaine action, historique), recherche d'agences via l'API Recherche d'entreprises (data.gouv), API d'import `POST /api/leads/ingest` |
| **Finances** | Saisie mensuelle des soldes (montants à la française : « 1 200 », « 1 200,50 € »), épargne mensuelle prévue (utilisée tant qu'il y a moins de 3 mois saisis) puis mesurée, projection jusqu'à `FINANCE_HORIZON`, objectifs avec date estimée, simulation |
| **Veille** | Deux outils à découvrir par jour, un informatique (JustGeek, Cachem, Belginux, puis Noted) et un IA (Product Hunt, BDM Outils, puis Show HN) : le plus récent jamais proposé, première source d'abord. Flux et filtres dans `api/app/services/veille.py` |

**Couleur du jour** : l'accent de l'interface change chaque jour (lundi lac, mardi sapin, mercredi ocre, jeudi framboise, vendredi ardoise, samedi lavande, dimanche cuivre), en clair et en sombre, contraste ≥ 4.5:1 vérifié. Couleurs de statut et rampes des graphiques fixes.

### Variables d'environnement (extrait)

| Variable | Défaut | Rôle |
|---|---|---|
| `SLEEP_GOAL_H` | `8` | Objectif de sommeil (dette de sommeil) |
| `SLEEP_TARGET_BED` / `SLEEP_TARGET_WAKE` | `23:00` / `07:00` | Plage cible de l'horloge du sommeil |
| `WEATHER_LAT` / `WEATHER_LON` / `WEATHER_NAME` | `48.8566` / `2.3522` / `Paris` | Position de la météo (Open-Meteo, sans clé) |
| `FINANCE_HORIZON` | `2028-10` | Fin de la projection financière |

### Nouveaux endpoints

- `GET /api/sport/calendar?metric=readiness|gym` : 365 jours, palier 0-4 par jour, séries.
- `GET /api/sport/sleep-clock` : coucher/lever des 30 dernières nuits, médiane, plage cible.
- `GET /api/weather` : météo actuelle, 12 h, 7 jours (cache 30 min ; 503 si Open-Meteo est injoignable sans cache).
- `GET /api/veille` : les deux outils du jour (un choix par jour, historique en base pour ne pas se répéter ; 503 si aucun flux ne répond et que l'historique est vide).
- `GET/PUT /api/finance/settings` : épargne mensuelle prévue.

L'historique de Training Readiness est remonté jusqu'à 1 an par le worker (`get_training_readiness_range`, blocs de 28 jours, 3 blocs par heure).

### Tests

```bash
docker compose build api
docker run --rm -v "$PWD/api:/app" -w /app homelab-dashboard-api \
  sh -c "pip install -q pytest==8.4.2 && python -m pytest -q -p no:cacheprovider"
```

Les tests de synchro de l'entraînement ont besoin d'un Postgres jetable (sinon ils sont sautés) :

```bash
docker network create trtest
docker run -d --rm --name trtest-db --network trtest -e POSTGRES_USER=t -e POSTGRES_PASSWORD=t -e POSTGRES_DB=t postgres:16-alpine
docker run --rm --network trtest -e TEST_DATABASE_URL=postgresql+psycopg://t:t@trtest-db/t \
  -v "$PWD/api:/app" -w /app homelab-dashboard-api \
  sh -c "pip install -q pytest==8.4.2 && python -m pytest -q -p no:cacheprovider"
```

### Connexion Garmin

Une seule fois, après `docker compose up` : double-clic sur `garmin-login.cmd` (ou `docker compose run --rm worker python -m app.garmin_login`).
Le script demande email, mot de passe et code MFA ; seuls des jetons de session sont enregistrés (volume `garmin_tokens`), le worker les rafraîchit tout seul.

### Debug Garmin

Les réponses brutes sont gardées dans `garmin_raw` : `http://localhost/api/sport/raw/training_status` (ou `sleep`, `hrv`, `readiness`, `race_predictions`, `endurance_score`, `hill_score`, `personal_records`...). Utile si une valeur reste vide.

### Types de leads

~60 types reliés à un code NAF (`api/app/services/naf.py`) : immobilier, juridique & finance, santé, artisans & BTP, commerce & restauration, beauté, auto, services B2B, loisirs & tourisme. Le type sert à la recherche data.gouv et au filtre du pipeline ; `GET /api/leads/segments` renvoie le catalogue.

### API d'import de leads

```bash
curl -X POST https://<machine>.<tailnet>.ts.net/api/leads/ingest \
  -H "X-API-Key: $LEADS_API_KEY" -H "Content-Type: application/json" \
  -d '[{"company":"Agence X","email":"contact@x.fr","city":"Boulogne"}]'
# -> {"created": 1, "skipped": 0, "ids": [12]}
```

Doublons ignorés (même SIREN, même email, ou même nom + code postal).

## Structure

```
api/app/
  routers/    tasks, garmin, sport, projects, leads, finance, weather
  services/   calculs purs (sport, santé, calendrier, finance, montants, météo) + clients data.gouv / Open-Meteo
api/tests/    pytest (parseur de montants, finances, calendrier, horloge du sommeil, météo)
  worker.py   synchro Garmin (jours + activités) et GitHub, toutes les heures
front/src/
  pages/      Home, Sport, Business, Finances
  components/ Tasks, Projects, Garmin, charts (SVG maison)
caddy/        Caddyfile
deploy/       install-ubuntu, update, backup, restore, garmin-login (serveur)
*.cmd         start-local, garmin-login, export-data (PC Windows)
```

## Roadmap

- [x] Squelette Compose + API + front
- [x] Module tâches
- [x] Sport : forme du jour, séances de salle, préparation rando
- [x] Business : pipeline, recherche data.gouv, API d'import
- [x] Finances : soldes mensuels, projection, objectifs
- [x] Connexion Garmin par jetons (garminconnect 0.3, MFA)
- [x] Types de leads (catalogue NAF)
- [ ] Projets dev : prochaines étapes éditables
- [ ] Alembic pour les migrations
- [ ] CI/CD GitHub Actions → GHCR → déploiement via Tailscale
- [x] Backups `pg_dump` nocturnes
- [x] Déploiement Ubuntu 24/24 (scripts `deploy/`)
