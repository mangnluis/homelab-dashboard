"""Calendrier annuel façon GitHub (onglet Santé) : une valeur par jour sur 365 jours,
un palier de couleur 0 à 4, et les séries de jours (en cours, meilleure de l'année).

Fonctions pures : elles prennent un dict {date: valeur} déjà lu en base.
"""

from bisect import bisect_right
from datetime import date, timedelta

CALENDAR_DAYS = 365

# Training Readiness : les 5 niveaux de Garmin (Très faible < 25, Faible < 50,
# Modérée < 75, Élevée < 95, Optimale)
READINESS_BOUNDS = (25, 50, 75, 95)
READINESS_LEGEND = ["Très faible", "Faible", "Modérée", "Élevée", "Optimale"]
READINESS_STREAK_MIN = 75  # un jour « en forme » = Élevée ou mieux

# Score de sommeil : même rampe à 5 paliers (Garmin : < 60 médiocre, 90+ excellent)
SLEEP_BOUNDS = (50, 65, 80, 90)


def level(value: float | None, bounds: tuple[float, ...]) -> int | None:
    """Palier 0..len(bounds) ; None si pas de valeur."""
    if value is None:
        return None
    return bisect_right(bounds, value)


def _bounds_legend(bounds, labels) -> list[dict]:
    lows = (0, *bounds)
    highs = (*(b - 1 for b in bounds), 100)
    return [{"level": i, "label": labels[i], "range": f"{lo}–{hi}"}
            for i, (lo, hi) in enumerate(zip(lows, highs))]


def streaks(days: list[date], hits: set[date], today: date, today_pending: bool) -> tuple[int, int, date | None]:
    """Série en cours et meilleure série (jours consécutifs dans `hits`).

    `today_pending` : la journée n'est pas finie (pas encore de score ou de séance) :
    aujourd'hui ne casse pas la série en cours, il la prolonge seulement s'il compte.
    Renvoie (en cours, meilleure, dernier jour de la meilleure).
    """
    best, best_end, run = 0, None, 0
    for d in days:
        run = run + 1 if d in hits else 0
        if run > best:
            best, best_end = run, d

    current, d = 0, today
    if today not in hits and today_pending:
        d = today - timedelta(days=1)
    while d in hits and d >= days[0]:
        current += 1
        d -= timedelta(days=1)
    return current, best, best_end


def year_calendar(metric: str, values: dict[date, float], today: date) -> dict:
    """metric = 'readiness' (valeur = score 0-100) ou 'gym' (valeur = nombre d'activités)."""
    start = today - timedelta(days=CALENDAR_DAYS - 1)
    days = [start + timedelta(days=i) for i in range(CALENDAR_DAYS)]

    if metric == "readiness":
        out = [{"day": d, "value": values.get(d), "level": level(values.get(d), READINESS_BOUNDS)} for d in days]
        hits = {d for d in days if (values.get(d) or 0) >= READINESS_STREAK_MIN}
        pending = values.get(today) is None
        legend = _bounds_legend(READINESS_BOUNDS, READINESS_LEGEND)
        streak_label = f"jours en forme élevée (≥ {READINESS_STREAK_MIN})"
        data_days = sum(1 for d in days if values.get(d) is not None)
    else:
        # Salle : chaque jour est connu (0 = pas de séance) ; palier 4 = jour de salle
        out = [{"day": d, "value": int(values.get(d, 0)), "level": 4 if values.get(d) else 0} for d in days]
        hits = {d for d in days if values.get(d)}
        pending = today not in hits
        legend = [{"level": 0, "label": "Sans salle", "range": None},
                  {"level": 4, "label": "Séance de salle", "range": None}]
        streak_label = "jours de salle d'affilée"
        data_days = CALENDAR_DAYS

    current, best, best_end = streaks(days, hits, today, pending)
    return {
        "metric": metric,
        "start": start,
        "end": today,
        "days": out,
        "legend": legend,
        "streak_label": streak_label,
        "current_streak": current,
        "best_streak": best,
        "best_streak_end": best_end,
        "hit_days": len(hits),
        "data_days": data_days,
    }
