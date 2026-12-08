"""Calculs sport : séances de salle par semaine, série, forme du jour."""

from collections.abc import Iterable
from datetime import date, timedelta


def week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def weekly_stats(activities: Iterable, today: date, n_weeks: int,
                 gym_types: set[str], hike_types: set[str]) -> list[dict]:
    """Agrège les activités par semaine (lundi). Une séance de salle = un jour avec
    au moins une activité de type salle (2 activités le même jour = 1 séance)."""
    first = week_start(today) - timedelta(weeks=n_weeks - 1)
    buckets = {
        first + timedelta(weeks=i): {
            "week_start": first + timedelta(weeks=i),
            "gym_days": set(),
            "minutes": 0.0,
            "elevation_m": 0.0,
            "hike_km": 0.0,
        }
        for i in range(n_weeks)
    }
    for a in activities:
        day = a.start_time.date()
        bucket = buckets.get(week_start(day))
        if bucket is None:
            continue
        bucket["minutes"] += a.duration_min or 0
        bucket["elevation_m"] += a.elevation_gain_m or 0
        if a.type_key in gym_types:
            bucket["gym_days"].add(day)
        if a.type_key in hike_types:
            bucket["hike_km"] += a.distance_km or 0

    return [
        {
            "week_start": b["week_start"],
            "gym_sessions": len(b["gym_days"]),
            "minutes": round(b["minutes"]),
            "elevation_m": round(b["elevation_m"]),
            "hike_km": round(b["hike_km"], 1),
        }
        for b in buckets.values()
    ]


def streak(weeks: list[dict], goal: int) -> int:
    """Semaines consécutives à l'objectif. La semaine en cours compte si l'objectif
    est déjà atteint, sinon elle ne casse pas la série."""
    count = 0
    for w in reversed(weeks[:-1]):
        if w["gym_sessions"] >= goal:
            count += 1
        else:
            break
    if weeks and weeks[-1]["gym_sessions"] >= goal:
        count += 1
    return count


def readiness(day, baseline_rhr: float | None) -> dict:
    """Feu vert / orange / rouge pour la salle ce soir, à partir du sommeil,
    de la Body Battery et de la FC au repos par rapport à ta moyenne."""
    if day is None:
        return {"level": "unknown", "label": "Pas de données aujourd'hui", "reasons": []}

    # Forerunner 265 : on s'appuie sur la Training Readiness de Garmin si dispo
    garmin_score = getattr(day, "readiness_score", None)
    if garmin_score is not None:
        reasons = [f"Training Readiness {garmin_score}/100"]
        if getattr(day, "recovery_time_min", None):
            reasons.append(f"Récupération restante : {round(day.recovery_time_min / 60)} h")
        if day.sleep_hours:
            reasons.append(f"Nuit de {day.sleep_hours:.1f} h")
        if garmin_score >= 60:
            return {"level": "green", "label": "Go pour la salle", "reasons": reasons}
        if garmin_score >= 33:
            return {"level": "orange", "label": "Séance légère", "reasons": reasons}
        return {"level": "red", "label": "Repos conseillé", "reasons": reasons}

    score, reasons = 0, []

    if day.sleep_hours is not None:
        if day.sleep_hours >= 7:
            score += 1
            reasons.append(f"Bonne nuit ({day.sleep_hours:.1f} h)")
        elif day.sleep_hours < 5.5:
            score -= 2
            reasons.append(f"Nuit courte ({day.sleep_hours:.1f} h)")
        else:
            reasons.append(f"Nuit moyenne ({day.sleep_hours:.1f} h)")

    # Valeur actuelle (pour une séance ce soir), sinon le max du jour
    bb = getattr(day, "body_battery_current", None)
    if bb is None:
        bb = day.body_battery_max
    if bb is not None:
        if bb >= 60:
            score += 1
            reasons.append(f"Body Battery haute ({bb})")
        elif bb < 30:
            score -= 2
            reasons.append(f"Body Battery basse ({bb})")
        else:
            reasons.append(f"Body Battery moyenne ({bb})")

    if day.resting_hr is not None and baseline_rhr:
        delta = day.resting_hr - baseline_rhr
        if delta >= 5:
            score -= 1
            reasons.append(f"FC repos +{delta:.0f} vs ta moyenne")

    if not reasons:
        return {"level": "unknown", "label": "Données incomplètes", "reasons": []}
    if score >= 1:
        return {"level": "green", "label": "Go pour la salle", "reasons": reasons}
    if score <= -2:
        return {"level": "red", "label": "Repos conseillé", "reasons": reasons}
    return {"level": "orange", "label": "Séance légère", "reasons": reasons}
