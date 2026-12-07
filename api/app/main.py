from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import models  # noqa: F401  (enregistre les tables)
from .db import Base, add_missing_columns, engine
from .routers import finance, garmin, leads, projects, sport, tasks


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Simple pour démarrer ; passer à Alembic quand le schéma se stabilise
    Base.metadata.create_all(engine)
    add_missing_columns("leads", {"segment": "VARCHAR(60)", "naf": "VARCHAR(6)"})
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
