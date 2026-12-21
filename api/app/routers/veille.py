from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from ..services import veille

router = APIRouter(prefix="/veille", tags=["veille"])


@router.get("")
async def get_veille():
    """Les deux articles du jour (informatique et IA), choisis une fois par jour.
    503 si aucun flux RSS ne répond et qu'aucun article n'est en cache."""
    try:
        return await run_in_threadpool(veille.today)
    except veille.VeilleUnavailable as exc:
        raise HTTPException(503, str(exc))
