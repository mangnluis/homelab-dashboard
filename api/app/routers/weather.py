from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from .. import config
from ..services import weather

router = APIRouter(prefix="/weather", tags=["météo"])


@router.get("")
async def get_weather():
    """Météo du jour, prochaines heures et 7 jours (Open-Meteo, cache 30 min).
    503 si Open-Meteo est injoignable et qu'aucune prévision n'est en cache."""
    try:
        raw, fetched_at, warning = await run_in_threadpool(weather.get_raw, config.WEATHER_LAT, config.WEATHER_LON)
    except weather.WeatherUnavailable as exc:
        raise HTTPException(503, str(exc))
    out = weather.build(raw, datetime.now(), config.WEATHER_NAME)
    out["fetched_at"] = datetime.fromtimestamp(fetched_at, timezone.utc)
    out["stale"] = warning is not None
    out["warning"] = warning
    return out
