from fastapi import APIRouter, HTTPException, Query
from starlette.concurrency import run_in_threadpool

from ..services import geo

router = APIRouter(prefix="/geo", tags=["géo"])


@router.get("/city")
async def city(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    """Ville et quartier d'une position arrondie à ~1 km (Nominatim, en cache).
    503 si Nominatim ne répond pas : le front garde alors la dernière ville connue."""
    try:
        return await run_in_threadpool(geo.reverse, lat, lon)
    except geo.GeoUnavailable as exc:
        raise HTTPException(503, str(exc))
