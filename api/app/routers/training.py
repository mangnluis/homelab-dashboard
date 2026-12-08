from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas_training import SyncIn, SyncOut
from ..services import training
from ..services.training_library import MUSCLES

router = APIRouter(prefix="/training", tags=["training"])


@router.get("/state", response_model=SyncOut)
def state(since: int = Query(0, ge=0), db: Session = Depends(get_db)):
    """État de l'entraînement : tout (since = 0) ou ce qui a changé depuis `since`."""
    cursor, entities = training.pull(db, since)
    return SyncOut(results=[], cursor=cursor, full=since == 0, entities=entities)


@router.post("/sync", response_model=SyncOut)
def sync(payload: SyncIn, db: Session = Depends(get_db)):
    """Reçoit les saisies faites (parfois hors ligne) sur le téléphone, applique
    la dernière modification de chaque objet, puis renvoie ce qui a changé
    depuis `since` (y compris ce que ce lot vient d'écrire)."""
    results = training.apply_changes(db, payload.changes)
    db.commit()
    cursor, entities = training.pull(db, payload.since)
    return SyncOut(results=results, cursor=cursor, full=payload.since == 0, entities=entities)


@router.get("/muscles")
def muscles():
    return MUSCLES
