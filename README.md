# Homelab Dashboard

Dashboard perso auto-hébergé sur un Dell OptiPlex (Ubuntu, 8 Go RAM), accessible via Tailscale : tâches, stats Garmin, suivi des projets dev.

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
| `api` | FastAPI : REST tâches / garmin / projets | 256 Mo |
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

## Structure

```
api/          FastAPI + worker (Python, SQLAlchemy 2)
  app/routers tasks, garmin, projects
  app/worker  synchro Garmin Connect + GitHub
front/        React + Vite (PWA installable)
caddy/        Caddyfile
```

## Roadmap

- [x] Squelette Compose + API + front
- [x] Module tâches
- [ ] Sync Garmin (à tester avec mes identifiants) + graphes Recharts
- [ ] Projets dev : prochaines étapes éditables
- [ ] Alembic pour les migrations
- [ ] CI/CD GitHub Actions → GHCR → déploiement via Tailscale
- [ ] Backups `pg_dump` nocturnes
