from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..services import veille

router = APIRouter(prefix="/veille", tags=["veille"])


@router.get("")
def get_veille(db: Session = Depends(get_db)):
    """Les deux outils du jour (informatique et IA), choisis une fois par jour.
    503 si aucun flux RSS ne répond et qu'aucun outil n'a encore été proposé."""
    try:
        return veille.today(db)
    except veille.VeilleUnavailable as exc:
        raise HTTPException(503, str(exc))
