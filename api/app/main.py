from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import models, models_training  # noqa: F401  (enregistre les tables)
from .db import SessionLocal, sync_schema
from .routers import finance, garmin, geo, leads, projects, sport, tasks, training, veille, weather
from .services.training import seed_library


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Simple pour démarrer ; passer à Alembic quand le schéma se stabilise
    sync_schema()  # crée les tables et ajoute les colonnes manquantes
    with SessionLocal() as db:
        seed_library(db)  # exercices pré-remplis manquants
    yield


# Caddy retire le préfixe /api ; uvicorn --root-path /api garde la doc dispo sur /api/docs
app = FastAPI(title="Homelab Dashboard API", lifespan=lifespan)


@app.get("/health", tags=["system"])
def health():
    return {"status": "ok"}


app.include_router(tasks.router)
app.include_router(garmin.router)
app.include_router(sport.router)
app.include_router(projects.router)
app.include_router(leads.router)
app.include_router(finance.router)
app.include_router(weather.router)
app.include_router(training.router)
app.include_router(geo.router)
app.include_router(veille.router)
