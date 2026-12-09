"""Nom de la ville (et du quartier) pour la carte de l'accueil, via Nominatim.

La position arrive déjà arrondie à ~1 km par le navigateur ; on l'arrondit de
nouveau ici par sécurité. Nominatim demande un User-Agent identifiable et au plus
une requête par seconde : User-Agent générique, verrou + délai, et cache mémoire
(une ville ne change pas de nom).
"""
import threading
import time

import httpx

URL = "https://nominatim.openstreetmap.org/reverse"
HEADERS = {"User-Agent": "homelab-dashboard/1.0 (self-hosted)"}
TIMEOUT_S = 8
CACHE_TTL_S = 30 * 24 * 3600
CACHE_MAX = 256

_cache: dict[tuple[float, float], tuple[float, dict]] = {}
_lock = threading.Lock()
_last_call = 0.0

CITY_KEYS = ("city", "town", "village", "municipality", "hamlet")
# Arrondissement d'abord, quartier ensuite ; pas les lieux-dits (neighbourhood), trop fins
DISTRICT_KEYS = ("borough", "suburb", "city_district", "quarter")


class GeoUnavailable(Exception):
    pass


def round_coord(lat: float, lon: float) -> tuple[float, float]:
    """Grille de 0,01° (~1,1 km en latitude, moins en longitude)."""
    return round(lat, 2), round(lon, 2)


def parse(raw: dict) -> dict:
    """Réponse Nominatim -> {city, district}. Le quartier n'est gardé que s'il
    diffère de la ville (« Paris 11e Arrondissement » -> « 11e arrondissement »)."""
    addr = raw.get("address") or {}
    city = next((addr[k] for k in CITY_KEYS if addr.get(k)), None) or raw.get("name") or None
    # Premier niveau qui apporte quelque chose (à Paris, city_district vaut « Paris »)
    district = next((addr[k] for k in DISTRICT_KEYS if addr.get(k) and addr[k] != city), None)
    if district and city and district.startswith(city + " "):
        district = district[len(city) + 1:]
    if district:
        district = district.replace("Arrondissement", "arrondissement")
    return {"city": city, "district": district}


def reverse(lat: float, lon: float) -> dict:
    global _last_call
    key = round_coord(lat, lon)
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL_S:
        return hit[1]
    with _lock:
        wait = 1.1 - (time.time() - _last_call)
        if wait > 0:
            time.sleep(wait)
        _last_call = time.time()
        try:
            resp = httpx.get(URL, params={"format": "jsonv2", "lat": key[0], "lon": key[1], "zoom": 14,
                                          "accept-language": "fr"}, headers=HEADERS, timeout=TIMEOUT_S)
            resp.raise_for_status()
            out = parse(resp.json())
        except (httpx.HTTPError, ValueError) as exc:
            raise GeoUnavailable(f"Nominatim injoignable : {exc}") from exc
    if not out["city"]:
        raise GeoUnavailable("Lieu sans nom de ville")
    if len(_cache) >= CACHE_MAX:
        _cache.pop(next(iter(_cache)))
    _cache[key] = (time.time(), out)
    return out
