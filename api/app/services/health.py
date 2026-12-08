"""Statistiques santé (Forerunner 265) et insights calculés.

Fonctions pures : elles prennent des lignes GarminDaily / GarminActivity (ou
n'importe quel objet avec les mêmes attributs) et renvoient des dicts prêts
pour l'API.
"""

from datetime import date, datetime, timedelta
from statistics import mean, pstdev

from . import garmin_parse as gp
from .calendar import SLEEP_BOUNDS, level as score_level
from .sport import week_start

RUN_TYPES = {"running", "treadmill_running", "trail_running", "track_running", "indoor_running"}

# Training Readiness Garmin : niveaux -> feu
READINESS_TONE = {"PRIME": "good", "HIGH": "good", "MODERATE": "warning", "LOW": "critical", "POOR": "critical"}
READINESS_FR = {"PRIME": "Optimale", "HIGH": "Élevée", "MODERATE": "Modérée", "LOW": "Faible", "POOR": "Très faible"}
HRV_FR = {"BALANCED": "Équilibrée", "UNBALANCED": "Déséquilibrée", "LOW": "Basse", "POOR": "Très basse", "NONE": "En calibrage"}
STATUS_FR = {
    "PRODUCTIVE": "Productif", "MAINTAINING": "Maintien", "RECOVERY": "Récupération",
    "PEAKING": "Pic de forme", "UNPRODUCTIVE": "Non productif", "DETRAINING": "Désentraînement",
    "OVERREACHING": "Surmenage", "STRAINED": "Sous tension", "NO_STATUS": "Pas de statut",
}
PR_TYPES = {  # typeId Garmin -> (libellé, unité)
    1: ("1 km", "time"), 3: ("5 km", "time"), 4: ("10 km", "time"),
    5: ("Semi-marathon", "time"), 6: ("Marathon", "time"), 7: ("Plus longue course", "distance"),
    12: ("Max de pas / jour", "count"),
}


def _avg(values, digits=1):
    vals = [v for v in values if v is not None]
    return round(mean(vals), digits) if vals else None


def _last(rows, attr):
    for r in reversed(rows):
        if getattr(r, attr) is not None:
            return getattr(r, attr), r.day
    return None, None


def _minutes_after_18h(dt: datetime) -> int:
    """Heure de coucher en minutes depuis 18 h (gère le passage de minuit)."""
    m = dt.hour * 60 + dt.minute
    return m - 18 * 60 if m >= 18 * 60 else m + 6 * 60


def _fmt_clock(minutes_after_18h: float) -> str:
    total = int(round(minutes_after_18h + 18 * 60)) % (24 * 60)
    return f"{total // 60:02d}:{total % 60:02d}"


# ------------------------------------------------------------------ sections
def readiness_section(rows) -> dict:
    today = rows[-1] if rows and rows[-1].day == date.today() else None
    if not today or today.readiness_score is None:
        return {"available": False}
    level = (today.readiness_level or "").upper()
    factors = [
        ("Sommeil", today.readiness_sleep_pct), ("Récupération", today.readiness_recovery_pct),
        ("VFC", today.readiness_hrv_pct), ("Charge (ACWR)", today.readiness_acwr_pct),
        ("Stress récent", today.readiness_stress_pct),
    ]
    return {
        "available": True,
        "score": today.readiness_score,
        "at": today.readiness_at,
        "from_wake": "WAKE" in (today.readiness_context or "").upper(),
        "wake_score": today.readiness_wake_score,
        "level": READINESS_FR.get(level, level.title() or "—"),
        "tone": READINESS_TONE.get(level, "neutral"),
        "feedback": (today.readiness_feedback or "").replace("_", " ").capitalize() or None,
        "recovery_hours": round(today.recovery_time_min / 60) if today.recovery_time_min else None,
        "factors": [{"label": l, "pct": p} for l, p in factors if p is not None],
    }


def sleep_section(rows, activities, goal_h: float) -> dict:
    nights = [r for r in rows if r.sleep_hours]
    last14 = nights[-14:]
    last7 = [r for r in nights if r.day > date.today() - timedelta(days=7)]
    last30 = [r for r in nights if r.day > date.today() - timedelta(days=30)]

    bedtimes = [_minutes_after_18h(r.sleep_start) for r in last14 if r.sleep_start]
    regularity = round(pstdev(bedtimes)) if len(bedtimes) >= 4 else None
    debt = round(sum(goal_h - r.sleep_hours for r in last7), 1) if last7 else None

    # Effet des séances du soir (après 19 h) sur la nuit qui suit
    evening_days = {a.start_time.date() for a in activities
                    if a.start_time.hour >= 19 and (a.duration_min or 0) >= 20}
    after, other = [], []
    for r in nights:
        if r.sleep_score is None:
            continue
        (after if (r.day - timedelta(days=1)) in evening_days else other).append(r.sleep_score)

    last = nights[-1] if nights else None
    return {
        "last": None if not last else {
            "day": last.day, "score": last.sleep_score, "hours": last.sleep_hours,
            "start": last.sleep_start, "end": last.sleep_end,
        },
        "nights": [{
            "day": r.day, "score": r.sleep_score, "deep": r.sleep_deep_h, "light": r.sleep_light_h,
            "rem": r.sleep_rem_h, "awake": r.sleep_awake_h, "hours": r.sleep_hours,
        } for r in last14],
        "avg_7": _avg(r.sleep_hours for r in last7),
        "avg_30": _avg(r.sleep_hours for r in last30),
        "score_avg_7": _avg((r.sleep_score for r in last7), 0),
        "bedtime_avg": _fmt_clock(mean(bedtimes)) if bedtimes else None,
        "bedtime_regularity_min": regularity,
        "debt_7d_h": debt,
        "goal_h": goal_h,
        "evening_effect": {
            "after_evening": _avg(after, 0), "other": _avg(other, 0),
            "n_after": len(after), "n_other": len(other),
        },
    }


def recovery_section(rows) -> dict:
    last30 = [r for r in rows if r.day > date.today() - timedelta(days=30)]
    rhr_values = [r.resting_hr for r in last30 if r.resting_hr]
    status, _ = _last(rows, "hrv_status")
    return {
        "hrv": [{"day": r.day, "value": r.hrv_last_night, "low": r.hrv_baseline_low,
                 "high": r.hrv_baseline_high} for r in last30 if r.hrv_last_night],
        "hrv_status": HRV_FR.get((status or "").upper(), status),
        "hrv_weekly_avg": _last(rows, "hrv_weekly_avg")[0],
        "rhr": [{"day": r.day, "value": r.resting_hr} for r in last30 if r.resting_hr],
        "rhr_avg_30": _avg(rhr_values),
        "body_battery": [{"day": r.day, "current": r.body_battery_current,
                          "high": r.body_battery_max, "low": r.bb_lowest,
                          "charged": r.bb_charged, "drained": r.bb_drained}
                         for r in rows[-14:] if r.body_battery_max is not None],
        "spo2_avg_7": _avg(r.spo2_avg for r in rows[-7:]),
        "respiration_avg_7": _avg(r.respiration_avg for r in rows[-7:]),
        "stress_avg_7": _avg((r.stress_avg for r in rows[-7:]), 0),
    }


def load_section(rows, activities, n_weeks: int = 12) -> dict:
    status, _ = _last(rows, "training_status")
    acute, _ = _last(rows, "acute_load")
    chronic, _ = _last(rows, "chronic_load")
    acwr, _ = _last(rows, "acwr")
    if acwr is None and acute and chronic:
        acwr = round(acute / chronic, 2)

    first = week_start(date.today()) - timedelta(weeks=n_weeks - 1)
    weeks = {first + timedelta(weeks=i): {"load": 0.0, "minutes": 0.0} for i in range(n_weeks)}
    this_week = week_start(date.today())
    zones = [0.0] * 5
    for a in activities:
        w = weeks.get(week_start(a.start_time.date()))
        if w is not None:
            w["load"] += a.training_load or 0
            w["minutes"] += a.duration_min or 0
        if week_start(a.start_time.date()) == this_week:
            for i in range(5):
                zones[i] += getattr(a, f"hr_z{i + 1}_s") or 0

    return {
        "status": STATUS_FR.get((status or "").upper(), status),
        "acute": acute, "chronic": chronic, "acwr": acwr,
        "weeks": [{"week_start": k, "load": round(v["load"]), "minutes": round(v["minutes"])}
                  for k, v in weeks.items()],
        "zones_week_min": [round(z / 60) for z in zones],
        "recent_effects": [{
            "day": a.start_time.date(), "name": a.name or a.type_key, "aerobic": a.aerobic_te,
            "anaerobic": a.anaerobic_te, "label": (a.te_label or "").replace("_", " ").capitalize() or None,
            "load": a.training_load,
        } for a in sorted(activities, key=lambda a: a.start_time, reverse=True)
            if a.aerobic_te is not None][:6],
    }


def running_section(rows, activities, snapshots: dict, n_weeks: int = 12) -> dict:
    runs = sorted((a for a in activities if a.type_key in RUN_TYPES), key=lambda a: a.start_time)
    first = week_start(date.today()) - timedelta(weeks=n_weeks - 1)
    weekly = {first + timedelta(weeks=i): 0.0 for i in range(n_weeks)}
    for r in runs:
        ws = week_start(r.start_time.date())
        if ws in weekly:
            weekly[ws] += r.distance_km or 0

    vo2 = [{"day": r.day, "value": r.vo2max} for r in rows if r.vo2max]
    vo2_now = vo2[-1]["value"] if vo2 else None
    month_ago = [v for v in vo2 if v["day"] <= date.today() - timedelta(days=30)]
    vo2_delta = round(vo2_now - month_ago[-1]["value"], 1) if vo2_now and month_ago else None

    preds = gp.parse_race_predictions(snapshots.get("race_predictions"))
    return {
        "vo2max": vo2_now,
        "vo2max_delta_30d": vo2_delta,
        "vo2max_series": vo2[-180:],
        "race_predictions": [{"label": l, "seconds": preds.get(k)} for k, l in
                             [("5k", "5 km"), ("10k", "10 km"), ("half", "Semi"), ("marathon", "Marathon")]
                             if preds.get(k)],
        "weekly_km": [{"week_start": k, "km": round(v, 1)} for k, v in weekly.items()],
        "recent_runs": [{
            "day": r.start_time.date(), "name": r.name, "km": r.distance_km,
            "pace_s_per_km": round(1000 / r.avg_speed_ms) if r.avg_speed_ms else None,
            "avg_hr": r.avg_hr, "cadence": r.cadence, "power": r.avg_power,
            "aerobic_te": r.aerobic_te,
        } for r in reversed(runs[-8:])],
        "records": parse_records(snapshots.get("personal_records")),
        "endurance_score": gp.parse_score(snapshots.get("endurance_score"), "overallScore", "enduranceScore", "avg"),
        "hill_score": gp.parse_score(snapshots.get("hill_score"), "overallScore", "hillScore"),
        "fitness_age": gp.parse_score(snapshots.get("fitness_age"), "fitnessAge", "achievableFitnessAge"),
        "chronological_age": gp.parse_score(snapshots.get("fitness_age"), "chronologicalAge"),
    }


def parse_records(data) -> list[dict]:
    """Records perso Garmin (un par type), dans l'ordre de PR_TYPES."""
    best: dict[int, dict] = {}
    for d in gp.walk(data):
        type_id = d.get("typeId")
        if type_id in PR_TYPES and d.get("value") is not None and type_id not in best:
            label, unit = PR_TYPES[type_id]
            when = d.get("prStartTimeGmtFormatted") or d.get("actStartDateTimeInGMTFormatted")
            best[type_id] = {"label": label, "unit": unit, "value": d["value"],
                             "date": str(when)[:10] if when else None}
    return [best[t] for t in PR_TYPES if t in best]


def activity_section(rows) -> dict:
    today = date.today()
    this_week = week_start(today)
    week_rows = [r for r in rows if r.day >= this_week]
    moderate = sum(r.intensity_moderate or 0 for r in week_rows)
    vigorous = sum(r.intensity_vigorous or 0 for r in week_rows)
    last14 = rows[-14:]
    return {
        "steps": [{"day": r.day, "value": r.steps, "goal": r.steps_goal} for r in last14 if r.steps is not None],
        "steps_avg_7": _avg((r.steps for r in rows[-7:]), 0),
        "intensity_week": {"moderate": moderate, "vigorous": vigorous,
                           "total": moderate + 2 * vigorous, "goal": 150},
        "floors_avg_7": _avg(r.floors for r in rows[-7:]),
        "active_kcal_avg_7": _avg((r.active_kcal for r in rows[-7:]), 0),
    }


# ------------------------------------------------------------------ insights
def insights(rows, sleep: dict, recovery: dict, load: dict, running: dict, activity: dict) -> list[dict]:
    out = []

    def add(tone, text):
        out.append({"tone": tone, "text": text})

    # VFC sous la base plusieurs nuits d'affilée
    hrv = recovery["hrv"]
    below = 0
    for h in reversed(hrv):
        if h["low"] and h["value"] < h["low"]:
            below += 1
        else:
            break
    if below >= 3:
        add("warning", f"Ta VFC est sous ta plage habituelle depuis {below} nuits : privilégie la récup.")
    elif hrv and hrv[-1]["low"] and hrv[-1]["high"] and hrv[-1]["low"] <= hrv[-1]["value"] <= hrv[-1]["high"]:
        add("good", "VFC dans ta plage habituelle : ton système nerveux récupère bien.")

    # FC repos qui grimpe
    rhr = recovery["rhr"]
    if rhr and recovery["rhr_avg_30"] and rhr[-1]["value"] >= recovery["rhr_avg_30"] + 5:
        add("warning", f"FC repos à {rhr[-1]['value']} bpm, +{rhr[-1]['value'] - recovery['rhr_avg_30']:.0f} vs ta moyenne : fatigue, stress ou début de maladie ?")

    # Sommeil
    if sleep["avg_7"] and sleep["avg_30"]:
        diff = round((sleep["avg_7"] - sleep["avg_30"]) * 60)
        if diff <= -30:
            add("warning", f"Tu dors {-diff} min de moins par nuit cette semaine que sur le mois.")
        elif diff >= 30:
            add("good", f"Tu dors {diff} min de plus par nuit cette semaine que sur le mois.")
    if sleep["debt_7d_h"] and sleep["debt_7d_h"] >= 3:
        add("warning", f"Dette de sommeil : {sleep['debt_7d_h']} h sur 7 jours par rapport à ton objectif de {sleep['goal_h']:g} h.")
    if sleep["bedtime_regularity_min"] and sleep["bedtime_regularity_min"] >= 60:
        add("info", f"Heure de coucher irrégulière (±{sleep['bedtime_regularity_min']} min) : la régularité améliore la qualité du sommeil.")
    eff = sleep["evening_effect"]
    if eff["n_after"] >= 5 and eff["n_other"] >= 5 and eff["after_evening"] is not None and eff["other"] is not None:
        delta = eff["after_evening"] - eff["other"]
        if abs(delta) >= 4:
            sens = "plus bas" if delta < 0 else "plus haut"
            add("info", f"Après une séance le soir, ton score de sommeil est en moyenne {abs(delta):.0f} pts {sens} ({eff['n_after']} nuits analysées).")

    # Charge
    acwr = load["acwr"]
    if acwr and acwr > 1.5:
        add("critical", f"Charge aiguë très élevée (ratio {acwr:.2f}) : risque de blessure, allège quelques jours.")
    elif acwr and acwr > 1.3:
        add("warning", f"Charge en forte hausse (ratio {acwr:.2f}) : surveille ta récupération.")
    elif acwr and acwr < 0.8:
        add("info", f"Charge en baisse (ratio {acwr:.2f}) : bon moment pour une semaine plus intense si tu te sens bien.")

    # VO2 max
    if running["vo2max_delta_30d"] and running["vo2max_delta_30d"] >= 1:
        add("good", f"VO2 max +{running['vo2max_delta_30d']:g} en 30 jours ({running['vo2max']:g}).")
    elif running["vo2max_delta_30d"] and running["vo2max_delta_30d"] <= -1:
        add("warning", f"VO2 max {running['vo2max_delta_30d']:g} en 30 jours.")

    # Minutes intensives (OMS : 150 min / semaine)
    iw = activity["intensity_week"]
    if iw["total"] >= iw["goal"]:
        add("good", f"Objectif OMS atteint : {iw['total']} minutes intensives cette semaine.")

    order = {"critical": 0, "warning": 1, "info": 2, "good": 3}
    return sorted(out, key=lambda i: order[i["tone"]])


def build(rows, activities, snapshots: dict, sleep_goal_h: float) -> dict:
    sleep = sleep_section(rows, activities, sleep_goal_h)
    recovery = recovery_section(rows)
    load = load_section(rows, activities)
    running = running_section(rows, activities, snapshots)
    activity = activity_section(rows)
    return {
        "readiness": readiness_section(rows),
        "insights": insights(rows, sleep, recovery, load, running, activity),
        "sleep": sleep,
        "recovery": recovery,
        "load": load,
        "running": running,
        "activity": activity,
        "last_sync": rows[-1].day if rows else None,
    }


# ------------------------------------------------------------------ horloge du sommeil
CLOCK_START_H, CLOCK_SPAN_MIN = 20, 16 * 60  # axe 20 h -> 12 h le lendemain
CLOCK_NIGHTS = 30


def clock_minutes(dt: datetime) -> int:
    """Minutes depuis 20 h (gère minuit) : 22:30 -> 150, 07:00 -> 660. Hors de
    l'axe (12 h-20 h), renvoie une valeur > CLOCK_SPAN_MIN."""
    m = dt.hour * 60 + dt.minute
    return (m - CLOCK_START_H * 60) % (24 * 60)


def hhmm_minutes(value: str) -> int | None:
    """'23:00' -> minutes depuis 20 h ; None si mal formé."""
    try:
        h, m = (int(x) for x in value.strip().split(":"))
        return clock_minutes(datetime(2000, 1, 1, h % 24, m % 60))
    except (ValueError, AttributeError):
        return None


def sleep_clock(rows, today: date, target_bed: str, target_wake: str) -> dict:
    """Une barre par nuit (coucher -> lever) sur les 30 dernières nuits."""
    since = today - timedelta(days=CLOCK_NIGHTS - 1)
    nights = []
    for r in rows:
        if r.day < since or not r.sleep_start or not r.sleep_end:
            continue
        start, end = clock_minutes(r.sleep_start), clock_minutes(r.sleep_end)
        # Coucher avant 20 h (sieste, couché tôt) : collé au bord gauche de l'axe
        if start > CLOCK_SPAN_MIN:
            start = 0
        end = min(end, CLOCK_SPAN_MIN)
        if end <= start:
            continue
        nights.append({
            "day": r.day, "start": r.sleep_start, "end": r.sleep_end,
            "start_min": start, "end_min": end,
            "hours": r.sleep_hours if r.sleep_hours else round((r.sleep_end - r.sleep_start).total_seconds() / 3600, 2),
            "score": r.sleep_score, "level": score_level(r.sleep_score, SLEEP_BOUNDS),
        })
    beds = sorted(n["start_min"] for n in nights)
    median = None
    if beds:
        mid = len(beds) // 2
        median = beds[mid] if len(beds) % 2 else (beds[mid - 1] + beds[mid]) / 2
    return {
        "axis_start_h": CLOCK_START_H,
        "axis_span_min": CLOCK_SPAN_MIN,
        "nights": nights,
        "median_bed_min": median,
        "median_bed": _fmt_clock(median + (CLOCK_START_H - 18) * 60) if median is not None else None,
        "target": {
            "bed": target_bed, "wake": target_wake,
            "bed_min": hhmm_minutes(target_bed), "wake_min": hhmm_minutes(target_wake),
        },
        "levels": [
            {"level": i, "label": lbl}
            for i, lbl in enumerate(["< 50", "50–64", "65–79", "80–89", "90+"])
        ],
    }
