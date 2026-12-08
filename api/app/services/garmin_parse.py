"""Transforme les réponses JSON de Garmin Connect en colonnes.

Noms de champs : modèles typés de garminconnect 0.3 (DailyStats, SleepData,
HrvData, TrainingReadiness, Activity). Pour les endpoints non documentés
(statut d'entraînement, VO2 max, prédictions, endurance/hill score), on cherche
les clés n'importe où dans la réponse avec `find`, ce qui résiste aux
changements de structure. Les réponses brutes sont gardées dans garmin_raw.
"""

from collections.abc import Iterator
from datetime import datetime, timezone
from typing import Any


# ------------------------------------------------------------------ outils
def walk(obj: Any) -> Iterator[dict]:
    """Tous les dictionnaires imbriqués, en profondeur."""
    if isinstance(obj, dict):
        yield obj
        for v in obj.values():
            yield from walk(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from walk(v)


def find(obj: Any, key: str, default=None):
    """Première valeur non nulle pour `key`, n'importe où dans `obj`."""
    for d in walk(obj):
        if d.get(key) is not None:
            return d[key]
    return default


def hours(seconds) -> float | None:
    return round(seconds / 3600, 2) if seconds else None


def local_ts(ms) -> datetime | None:
    """Les timestamps *Local de Garmin sont l'heure locale encodée comme de l'UTC."""
    if not ms:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).replace(tzinfo=None)


def _int(v):
    return int(round(v)) if isinstance(v, (int, float)) else None


def _float(v, digits=1):
    return round(float(v), digits) if isinstance(v, (int, float)) else None


# ------------------------------------------------------------------ par endpoint
def parse_stats(s: dict | None) -> dict:
    s = s or {}
    return {
        "steps": s.get("totalSteps"),
        "steps_goal": s.get("dailyStepGoal"),
        "distance_m": s.get("totalDistanceMeters"),
        "active_kcal": s.get("activeKilocalories"),
        "floors": _float(s.get("floorsAscended")),
        "intensity_moderate": s.get("moderateIntensityMinutes"),
        "intensity_vigorous": s.get("vigorousIntensityMinutes"),
        "resting_hr": s.get("restingHeartRate"),
        "stress_avg": _int(s.get("averageStressLevel")),
        "stress_max": _int(s.get("maxStressLevel")),
        "body_battery_max": s.get("bodyBatteryHighestValue"),
        "body_battery_current": s.get("bodyBatteryMostRecentValue"),
        "bb_lowest": s.get("bodyBatteryLowestValue"),
        "bb_charged": s.get("bodyBatteryChargedValue"),
        "bb_drained": s.get("bodyBatteryDrainedValue"),
        # repli si l'endpoint sommeil ne renvoie rien
        "spo2_avg": _float(s.get("averageSpo2")),
        "respiration_avg": _float(s.get("avgWakingRespirationValue")),
    }


def parse_sleep(data: dict | None) -> dict:
    dto = (data or {}).get("dailySleepDTO") or {}
    scores = dto.get("sleepScores") or {}
    overall = scores.get("overall") or {}
    out = {
        "sleep_hours": hours(dto.get("sleepTimeSeconds")),
        "sleep_score": overall.get("value"),
        "sleep_deep_h": hours(dto.get("deepSleepSeconds")),
        "sleep_light_h": hours(dto.get("lightSleepSeconds")),
        "sleep_rem_h": hours(dto.get("remSleepSeconds")),
        "sleep_awake_h": hours(dto.get("awakeSleepSeconds")),
        "sleep_start": local_ts(dto.get("sleepStartTimestampLocal")),
        "sleep_end": local_ts(dto.get("sleepEndTimestampLocal")),
        "spo2_avg": _float(dto.get("avgSpO2") or dto.get("averageSpO2Value")),
        "respiration_avg": _float(dto.get("avgRespirationValue") or dto.get("averageRespirationValue")),
    }
    return {k: v for k, v in out.items() if v is not None}


def parse_hrv(data: dict | None) -> dict:
    summary = (data or {}).get("hrvSummary") or {}
    baseline = summary.get("baseline") or {}
    return {
        "hrv_last_night": _float(summary.get("lastNightAvg")),
        "hrv_weekly_avg": _float(summary.get("weeklyAvg")),
        "hrv_status": summary.get("status"),
        "hrv_baseline_low": _float(baseline.get("balancedLow")),
        "hrv_baseline_high": _float(baseline.get("balancedUpper")),
    }


def _local_iso(value) -> datetime | None:
    try:
        return datetime.fromisoformat(str(value)) if value else None
    except ValueError:
        return None


def parse_readiness(entries: list | dict | None) -> dict:
    """Plusieurs scores par jour (réveil, puis recalculs après une activité) :
    on garde le plus récent, et à part le score du réveil."""
    if isinstance(entries, dict):
        entries = [entries]
    entries = [e for e in (entries or []) if isinstance(e, dict) and e.get("score") is not None]
    if not entries:
        return {}

    def ts(e):
        return str(e.get("timestampLocal") or e.get("timestamp") or "")

    best = max(entries, key=ts)
    wake = [e for e in entries if "WAKE" in str(e.get("inputContext", "")).upper()]
    return {
        "readiness_score": best.get("score"),
        "readiness_at": _local_iso(best.get("timestampLocal")),
        "readiness_context": best.get("inputContext"),
        "readiness_wake_score": max(wake, key=ts).get("score") if wake else None,
        "readiness_level": best.get("level"),
        "readiness_feedback": best.get("feedbackShort"),
        "recovery_time_min": best.get("recoveryTime"),
        "readiness_sleep_pct": best.get("sleepScoreFactorPercent"),
        "readiness_recovery_pct": best.get("recoveryTimeFactorPercent"),
        "readiness_acwr_pct": best.get("acwrFactorPercent"),
        "readiness_hrv_pct": best.get("hrvFactorPercent"),
        "readiness_stress_pct": best.get("stressHistoryFactorPercent"),
    }


def parse_training_status(data: dict | None) -> dict:
    if not data:
        return {}
    phrase = find(data, "trainingStatusFeedbackPhrase")
    return {
        # ex. "PRODUCTIVE_6" -> "PRODUCTIVE"
        "training_status": phrase.rsplit("_", 1)[0] if isinstance(phrase, str) and phrase[-1:].isdigit() else phrase,
        "acute_load": _float(find(data, "dailyTrainingLoadAcute")),
        "chronic_load": _float(find(data, "dailyTrainingLoadChronic")),
        "acwr": _float(find(data, "dailyAcuteChronicWorkloadRatio"), 2),
        "vo2max": _float(find(data, "vo2MaxPreciseValue") or find(data, "vo2MaxValue")),
    }


def parse_max_metrics(data) -> dict:
    v = find(data, "vo2MaxPreciseValue") or find(data, "vo2MaxValue")
    return {"vo2max": _float(v)} if v else {}


def vo2max_series(data) -> list[tuple[str, float]]:
    """(date, vo2max) depuis une réponse get_max_metrics_range."""
    out = {}
    for d in walk(data):
        v = d.get("vo2MaxPreciseValue") or d.get("vo2MaxValue")
        day = d.get("calendarDate")
        if v and day:
            out[str(day)[:10]] = round(float(v), 1)
    return sorted(out.items())


def hrv_series(data) -> list[dict]:
    """Résumés quotidiens depuis get_hrv_data_range."""
    out = []
    for d in walk(data):
        if d.get("calendarDate") and ("lastNightAvg" in d or "weeklyAvg" in d):
            parsed = parse_hrv({"hrvSummary": d})
            out.append({"day": str(d["calendarDate"])[:10], **parsed})
    return out


def parse_race_predictions(data) -> dict:
    return {
        "5k": find(data, "time5K"),
        "10k": find(data, "time10K"),
        "half": find(data, "timeHalfMarathon"),
        "marathon": find(data, "timeMarathon"),
    }


def parse_score(data, *keys) -> float | None:
    for k in keys:
        v = find(data, k)
        if isinstance(v, (int, float)):
            return round(float(v), 1)
    return None


def parse_activity(a: dict) -> dict:
    def num(key, factor=1.0, digits=1):
        value = a.get(key)
        return round(value * factor, digits) if isinstance(value, (int, float)) and value else None

    return {
        "id": a["activityId"],
        "start_time": datetime.fromisoformat(a["startTimeLocal"]),
        "type_key": (a.get("activityType") or {}).get("typeKey", "unknown"),
        "name": a.get("activityName"),
        "duration_min": num("duration", 1 / 60),
        "distance_km": num("distance", 1 / 1000, 2),
        "elevation_gain_m": num("elevationGain", 1, 0),
        "avg_hr": _int(a.get("averageHR")),
        "max_hr": _int(a.get("maxHR")),
        "calories": _int(a.get("calories")),
        "avg_speed_ms": num("averageSpeed", 1, 3),
        "avg_power": num("avgPower"),
        "cadence": num("averageRunningCadenceInStepsPerMinute"),
        "aerobic_te": num("aerobicTrainingEffect"),
        "anaerobic_te": num("anaerobicTrainingEffect"),
        "training_load": num("activityTrainingLoad"),
        "te_label": a.get("trainingEffectLabel"),
        "vo2max": num("vO2MaxValue"),
        **{f"hr_z{i}_s": num(f"hrTimeInZone_{i}", 1, 0) for i in range(1, 6)},
    }
