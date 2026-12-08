from datetime import datetime, timedelta

from app.services import weather


def fake_raw(start=datetime(2026, 12, 8, 0, 0), probs=None, codes=None):
    hours = [start + timedelta(hours=i) for i in range(48)]
    probs = probs or {}
    codes = codes or {}
    days = [(start + timedelta(days=i)).date() for i in range(7)]
    return {
        "current": {"temperature_2m": 12.4, "apparent_temperature": 9.8, "weather_code": 3, "is_day": 1},
        "hourly": {
            "time": [h.strftime("%Y-%m-%dT%H:%M") for h in hours],
            "temperature_2m": [10 + (i % 24) / 4 for i in range(48)],
            "precipitation_probability": [probs.get(i, 5) for i in range(48)],
            "weather_code": [codes.get(i, 3) for i in range(48)],
            "is_day": [1 if 8 <= h.hour < 17 else 0 for h in hours],
        },
        "daily": {
            "time": [x.isoformat() for x in days],
            "weather_code": [3, 61, 0, 95, 2, 63, 0],
            "temperature_2m_max": [14, 12, 15, 13, 16, 17, 11],
            "temperature_2m_min": [6, 5, 7, 6, 8, 9, 4],
            "precipitation_probability_max": [20, 80, 10, 90, 30, 75, 5],
            "precipitation_sum": [0, 6, 0, 12, 0.5, 8, 0],
            "sunrise": [f"{x}T08:30" for x in days],
            "sunset": [f"{x}T16:55" for x in days],
        },
    }


NOW = datetime(2026, 12, 8, 14, 20)


def test_sentence_with_rain_later():
    out = weather.build(fake_raw(probs={18: 70}), NOW, "Paris")
    assert out["summary"] == "12°, couvert, pluie probable vers 18 h."
    assert out["rain_hour"]["hour"] == 18
    assert out["evening_rain"] is None


def test_sentence_dry():
    out = weather.build(fake_raw(), NOW, "Paris")
    assert out["summary"] == "12°, couvert, pas de pluie prévue d'ici ce soir."


def test_evening_rain_for_gym():
    out = weather.build(fake_raw(probs={20: 55, 21: 80}), NOW, "Paris")
    assert out["evening_rain"]["hour"] == 21
    assert out["evening_rain"]["precip_prob"] == 80


def test_past_hours_ignored_and_strip_starts_now():
    out = weather.build(fake_raw(probs={9: 90}), NOW, "Paris")
    assert out["rain_hour"] is None  # la pluie de 9 h est passée
    assert out["hourly"][0]["hour"] == 14
    assert len(out["hourly"]) == weather.HOURS_AHEAD


def test_daily_and_hike_verdicts():
    out = weather.build(fake_raw(), NOW, "Paris")
    days = out["daily"]
    assert len(days) == 7
    by_day = {x["day"].isoformat(): x for x in days}
    sat, sun = by_day["2026-12-12"], by_day["2026-12-13"]
    assert sat["weekend"] and sun["weekend"]
    assert sat["hike"]["tone"] == "good"
    assert sun["hike"]["tone"] == "critical"  # 75 % et 8 mm
    assert by_day["2026-12-11"]["hike"]["label"] == "À éviter"  # orage
    assert out["today"]["sunset"] == "2026-12-08T16:55"


def test_unknown_code():
    assert weather.condition(1234) == ("conditions inconnues", "cloud")


def test_unavailable_without_cache(monkeypatch):
    import httpx
    import pytest

    def boom(*a, **k):
        raise httpx.ConnectError("hors ligne")

    monkeypatch.setattr(weather, "fetch_raw", boom)
    monkeypatch.setattr(weather, "_cache", {"at": 0.0, "raw": None, "key": None})
    with pytest.raises(weather.WeatherUnavailable):
        weather.get_raw(1.0, 2.0)


def test_stale_cache_served_when_down(monkeypatch):
    import httpx

    raw = fake_raw()
    monkeypatch.setattr(weather, "_cache", {"at": 1.0, "raw": raw, "key": (1.0, 2.0)})
    monkeypatch.setattr(weather, "fetch_raw", lambda *a: (_ for _ in ()).throw(httpx.ConnectError("x")))
    got, _, warning = weather.get_raw(1.0, 2.0)
    assert got is raw and warning
