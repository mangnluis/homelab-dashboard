"""Météo via Open-Meteo (gratuit, sans clé), avec un cache mémoire de 30 min.

`fetch_raw` parle au réseau ; `build` est une fonction pure (testée) qui met en
forme la réponse brute pour l'instant `now` : les « prochaines heures » restent
justes même quand la réponse vient du cache.
"""

import logging
import threading
import time
from datetime import date, datetime

import httpx

log = logging.getLogger("weather")

URL = "https://api.open-meteo.com/v1/forecast"
CACHE_TTL_S = 30 * 60
TIMEOUT_S = 8
HOURS_AHEAD = 12
RAIN_PROB = 50           # % à partir duquel on parle de « pluie probable »
EVENING_HOURS = (20, 21)  # créneau de salle du soir

# Codes météo WMO -> (libellé, icône). Icônes = clés traduites en lucide-react côté front.
WMO = {
    0: ("ciel dégagé", "clear"), 1: ("plutôt dégagé", "clear"), 2: ("partiellement nuageux", "partly"),
    3: ("couvert", "cloud"), 45: ("brouillard", "fog"), 48: ("brouillard givrant", "fog"),
    51: ("bruine légère", "drizzle"), 53: ("bruine", "drizzle"), 55: ("bruine forte", "drizzle"),
    56: ("bruine verglaçante", "drizzle"), 57: ("bruine verglaçante", "drizzle"),
    61: ("pluie faible", "rain"), 63: ("pluie", "rain"), 65: ("forte pluie", "rain"),
    66: ("pluie verglaçante", "rain"), 67: ("pluie verglaçante", "rain"),
    71: ("neige faible", "snow"), 73: ("neige", "snow"), 75: ("forte neige", "snow"), 77: ("grains de neige", "snow"),
    80: ("averses", "showers"), 81: ("averses", "showers"), 82: ("fortes averses", "showers"),
    85: ("averses de neige", "snow"), 86: ("averses de neige", "snow"),
    95: ("orage", "storm"), 96: ("orage avec grêle", "storm"), 99: ("orage avec grêle", "storm"),
}
WET = {"drizzle", "rain", "showers", "snow", "storm"}


class WeatherUnavailable(Exception):
    pass


def condition(code) -> tuple[str, str]:
    return WMO.get(int(code), ("conditions inconnues", "cloud")) if code is not None else ("—", "cloud")


# ------------------------------------------------------------------ réseau + cache
_cache: dict = {"at": 0.0, "raw": None, "key": None}
_lock = threading.Lock()


def fetch_raw(lat: float, lon: float) -> dict:
    params = {
        "latitude": lat, "longitude": lon, "timezone": "Europe/Paris", "forecast_days": 7,
        "current": "temperature_2m,apparent_temperature,weather_code,is_day",
        "hourly": "temperature_2m,precipitation_probability,weather_code,is_day",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,"
                 "precipitation_sum,sunrise,sunset",
    }
    resp = httpx.get(URL, params=params, timeout=TIMEOUT_S)
    resp.raise_for_status()
    data = resp.json()
    if "hourly" not in data or "daily" not in data:
        raise ValueError("réponse Open-Meteo incomplète")
    return data


def get_raw(lat: float, lon: float) -> tuple[dict, float, str | None]:
    """(réponse brute, horodatage, erreur). Sert le cache s'il a moins de 30 min ;
    si Open-Meteo ne répond pas, sert le dernier cache connu (marqué périmé)."""
    key = (lat, lon)
    with _lock:
        fresh = _cache["raw"] is not None and _cache["key"] == key and time.time() - _cache["at"] < CACHE_TTL_S
        if fresh:
            return _cache["raw"], _cache["at"], None
        try:
            raw = fetch_raw(lat, lon)
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("Open-Meteo indisponible : %s", exc)
            if _cache["raw"] is not None and _cache["key"] == key:
                return _cache["raw"], _cache["at"], "Open-Meteo injoignable, dernières prévisions connues"
            raise WeatherUnavailable("Météo indisponible pour l'instant (Open-Meteo injoignable)") from exc
        _cache.update(at=time.time(), raw=raw, key=key)
        return raw, _cache["at"], None


# ------------------------------------------------------------------ mise en forme
def _hike(day: dict) -> dict:
    """Verdict rando pour un jour (mis en avant le week-end)."""
    prob = day["precip_prob"] or 0
    if day["icon"] == "storm" or prob >= 70 or (day["precip_mm"] or 0) >= 5:
        return {"tone": "critical", "label": "À éviter"}
    if prob >= 40 or day["icon"] in WET or (day["max"] is not None and day["max"] >= 32):
        return {"tone": "warning", "label": "Incertain"}
    return {"tone": "good", "label": "Bon pour la rando"}


def _rain_phrase(hour: int, now_hour: int) -> str:
    if hour == now_hour:
        return "pluie probable dès maintenant"
    return f"pluie probable vers {hour} h"


def build(raw: dict, now: datetime, name: str) -> dict:
    cur = raw.get("current") or {}
    h = raw["hourly"]
    hours = [
        {"time": t, "temp": h["temperature_2m"][i], "precip_prob": h["precipitation_probability"][i],
         "code": h["weather_code"][i], "is_day": bool(h["is_day"][i])}
        for i, t in enumerate(h["time"])
    ]
    for x in hours:
        x["dt"] = datetime.fromisoformat(x["time"])
        x["condition"], x["icon"] = condition(x["code"])
    now_slot = now.replace(minute=0, second=0, microsecond=0)
    upcoming = [x for x in hours if x["dt"] >= now_slot]
    today_rest = [x for x in upcoming if x["dt"].date() == now.date()]

    rain_hour = next((x for x in today_rest if (x["precip_prob"] or 0) >= RAIN_PROB), None)
    evening = [x for x in today_rest if x["dt"].hour in EVENING_HOURS and (x["precip_prob"] or 0) >= RAIN_PROB]
    evening_rain = max(evening, key=lambda x: x["precip_prob"]) if evening else None

    d = raw["daily"]
    days = []
    for i, iso in enumerate(d["time"]):
        day = date.fromisoformat(iso)
        label, icon = condition(d["weather_code"][i])
        item = {
            "day": day, "code": d["weather_code"][i], "condition": label, "icon": icon,
            "min": d["temperature_2m_min"][i], "max": d["temperature_2m_max"][i],
            "precip_prob": d["precipitation_probability_max"][i], "precip_mm": d["precipitation_sum"][i],
            "sunrise": d["sunrise"][i], "sunset": d["sunset"][i], "weekend": day.weekday() >= 5,
        }
        item["hike"] = _hike(item)
        days.append(item)
    today = next((x for x in days if x["day"] == now.date()), days[0] if days else None)

    # Conditions actuelles : « current » d'Open-Meteo, sinon l'heure en cours
    slot = upcoming[0] if upcoming else None
    temp = cur.get("temperature_2m", slot["temp"] if slot else None)
    code = cur.get("weather_code", slot["code"] if slot else None)
    cond, icon = condition(code)
    is_day = bool(cur.get("is_day", slot["is_day"] if slot else 1))

    parts = [f"{round(temp)}°" if temp is not None else None, cond]
    if rain_hour:
        parts.append(_rain_phrase(rain_hour["dt"].hour, now.hour))
    elif icon not in WET:
        parts.append("pas de pluie prévue d'ici ce soir")
    sentence = ", ".join(p for p in parts if p) + "."

    def hour_out(x):
        return {"time": x["time"], "hour": x["dt"].hour, "temp": x["temp"], "precip_prob": x["precip_prob"],
                "condition": x["condition"], "icon": x["icon"], "is_day": x["is_day"]}

    return {
        "location": name,
        "current": {
            "temp": temp, "feels_like": cur.get("apparent_temperature"),
            "condition": cond, "icon": icon, "is_day": is_day,
        },
        "today": None if not today else {
            "min": today["min"], "max": today["max"], "precip_prob": today["precip_prob"],
            "sunrise": today["sunrise"], "sunset": today["sunset"],
        },
        "summary": sentence,
        "rain_hour": hour_out(rain_hour) if rain_hour else None,
        "evening_rain": hour_out(evening_rain) if evening_rain else None,
        "hourly": [hour_out(x) for x in upcoming[:HOURS_AHEAD]],
        "daily": days,
    }
