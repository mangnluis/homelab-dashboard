# Homelab Dashboard

Dashboard perso auto-hébergé sur un Dell OptiPlex (Ubuntu, 8 Go RAM), accessible via Tailscale : tâches, sport (Garmin), pipeline business, finances, projets dev.

## Architecture

```
Téléphone / PC ──Tailscale──► OptiPlex
                               │
                          web (Caddy + front React buildé)  :80
                               │ /api/*
                          api (FastAPI) ──── db (PostgreSQL)
                                                 ▲
                          worker (même image) ───┘  synchro Garmin + GitHub (1 h)
```

| Service | Rôle | Limite RAM |
|---|---|---|
| `web` | Caddy : sert le front, proxy `/api` | 128 Mo |
| `api` | FastAPI : REST tâches / sport / leads / finances / projets | 256 Mo |
| `worker` | APScheduler : synchro Garmin + GitHub | 256 Mo |
| `db` | PostgreSQL 16 | 512 Mo |

## Démarrage (prod ou test local complet)

```bash
cp .env.example .env    # puis remplir les valeurs
docker compose up -d --build
```

- Dashboard : http://localhost (ou http://optiplex via Tailscale)
- Doc API : http://localhost/api/docs

## Dev local (hot reload)

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db api
cd front && npm install && npm run dev
```

Front sur http://localhost:5173, API sur http://localhost:8000/docs.

## Modules

| Onglet | Contenu |
|---|---|
| **Accueil** | Aperçu sport, tâches, actions business dues, projets dev, patrimoine |
| **Sport** | « Salle ce soir ? » (sommeil + Body Battery + FC repos vs moyenne 30 j), séances de salle / objectif hebdo + série, D+ et km rando, dernières activités |
| **Business** | Pipeline de leads (statuts, prochaine action, historique), recherche d'agences via l'API Recherche d'entreprises (data.gouv), API d'import `POST /api/leads/ingest` |
| **Finances** | Saisie mensuelle des soldes, épargne moyenne, projection jusqu'à `FINANCE_HORIZON`, objectifs avec date estimée, simulation |

### Connexion Garmin

Une seule fois, après `docker compose up` : double-clic sur `garmin-login.cmd` (ou `docker compose run --rm worker python -m app.garmin_login`).
Le script demande email, mot de passe et code MFA ; seuls des jetons de session sont enregistrés (volume `garmin_tokens`), le worker les rafraîchit tout seul.

### Types de leads

~60 types reliés à un code NAF (`api/app/services/naf.py`) : immobilier, juridique & finance, santé, artisans & BTP, commerce & restauration, beauté, auto, services B2B, loisirs & tourisme. Le type sert à la recherche data.gouv et au filtre du pipeline ; `GET /api/leads/segments` renvoie le catalogue.

### API d'import de leads

```bash
curl -X POST http://optiplex/api/leads/ingest \
  -H "X-API-Key: $LEADS_API_KEY" -H "Content-Type: application/json" \
  -d '[{"company":"Agence X","email":"contact@x.fr","city":"Boulogne"}]'
# -> {"created": 1, "skipped": 0, "ids": [12]}
```

Doublons ignorés (même SIREN, même email, ou même nom + code postal).

## Structure

```
api/app/
  routers/    tasks, garmin, sport, projects, leads, finance
  services/   calculs purs (sport, finance) + client API data.gouv
  worker.py   synchro Garmin (jours + activités) et GitHub, toutes les heures
front/src/
  pages/      Home, Sport, Business, Finances
  components/ Tasks, Projects, Garmin, charts (SVG maison)
caddy/        Caddyfile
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
- [ ] Backups `pg_dump` nocturnes
