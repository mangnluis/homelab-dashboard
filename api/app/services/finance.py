"""Calculs finances : historique mensuel, épargne moyenne, projection, objectifs.

Projection volontairement simple : chaque mois, total = total x (1 + taux/12) + épargne,
où l'épargne est la variation moyenne des 6 derniers mois, intérêts estimés retirés.
"""

from collections import defaultdict
from datetime import date
from itertools import pairwise

SAVING_WINDOW = 6
MAX_ETA_MONTHS = 240


def add_months(d: date, n: int) -> date:
    years, month0 = divmod(d.month - 1 + n, 12)
    return date(d.year + years, month0 + 1, 1)


def month_range(start: date, end: date) -> list[date]:
    months, m = [], start
    while m <= end:
        months.append(m)
        m = add_months(m, 1)
    return months


def summarize(accounts, snapshots, goals, horizon: date,
              monthly_saving_override: float | None = None) -> dict:
    accounts_by_id = {a.id: a for a in accounts}
    empty = {
        "latest_total": 0.0, "latest_month": None, "monthly_saving": 0.0,
        "weighted_rate": 0.0, "horizon": horizon, "months": [], "by_account": [],
        "goals": [_goal(g, 0.0, None) for g in goals],
    }
    if not snapshots:
        return empty

    by_month: dict[date, dict[int, float]] = defaultdict(dict)
    for s in snapshots:
        by_month[s.month][s.account_id] = s.balance

    first, last = min(by_month), max(by_month)
    running: dict[int, float] = {}
    actual = []
    for m in month_range(first, last):
        running.update(by_month.get(m, {}))  # report du dernier solde connu
        actual.append({"month": m, "total": round(sum(running.values()), 2), "projected": False})

    latest = actual[-1]["total"]
    rate = (
        sum(bal * accounts_by_id[aid].annual_rate for aid, bal in running.items()
            if aid in accounts_by_id) / latest / 100
        if latest > 0 else 0.0
    )

    recent = actual[-(SAVING_WINDOW + 1):]
    if len(recent) >= 2:
        diffs = [b["total"] - a["total"] * (1 + rate / 12) for a, b in pairwise(recent)]
        saving = sum(diffs) / len(diffs)
    else:
        saving = 0.0
    if monthly_saving_override is not None:
        saving = monthly_saving_override

    # Projection jusqu'à l'horizon (affichée) et au-delà (pour les ETA d'objectifs)
    projected, total, m = [], latest, last
    long_run = [(last, latest)]
    for i in range(MAX_ETA_MONTHS):
        m = add_months(m, 1)
        total = total * (1 + rate / 12) + saving
        long_run.append((m, total))
        if m <= horizon:
            projected.append({"month": m, "total": round(total, 2), "projected": True})

    goals_out = []
    for g in goals:
        eta = next((mm for mm, t in long_run if t >= g.target_amount), None)
        goals_out.append(_goal(g, latest, eta))

    return {
        "latest_total": latest,
        "latest_month": last,
        "monthly_saving": round(saving, 2),
        "weighted_rate": round(rate * 100, 2),
        "horizon": horizon,
        "months": actual + projected,
        "by_account": [
            {"account_id": aid, "name": accounts_by_id[aid].name,
             "kind": accounts_by_id[aid].kind, "balance": round(bal, 2)}
            for aid, bal in running.items() if aid in accounts_by_id
        ],
        "goals": goals_out,
    }


def _goal(g, latest: float, eta: date | None) -> dict:
    deadline = g.target_date.replace(day=1) if g.target_date else None
    return {
        "id": g.id,
        "name": g.name,
        "target_amount": g.target_amount,
        "target_date": g.target_date,
        "progress": round(min(latest / g.target_amount, 1.0), 4) if g.target_amount else 0.0,
        "eta": eta,
        "on_track": eta is not None and (deadline is None or eta <= deadline),
    }
