"""Calculs finances : historique mensuel, apports, projection par compte, objectifs.

Projection compte par compte : chaque mois, solde = solde x (1 + taux du compte / 12),
puis on ajoute l'apport du compte, sans dépasser son plafond éventuel. L'apport
n'étant pas réparti au prorata des soldes, c'est le seul moyen de compter juste les
intérêts (100 € sur un livret à 3 % ne rapportent pas comme 100 € sur un compte à 0 %).
Approximation assumée : intérêts composés chaque mois (les livrets réels calculent par
quinzaine et versent une fois par an).

Apports utilisés, par ordre de priorité :
1. « simulated » : un total saisi dans « Simuler », réparti comme les apports par compte
   (ou au prorata des soldes s'il n'y en a pas) ;
2. « accounts » : les apports saisis sur les comptes (dès qu'au moins un l'est) ;
3. « planned » : l'ancienne épargne prévue globale, répartie au prorata des soldes,
   tant que l'historique compte moins de MIN_HISTORY_MONTHS mois ;
4. « measured » : l'apport moyen mesuré sur chaque compte (6 derniers mois, intérêts retirés) ;
5. « none » : rien de connu -> 0, projection avec les seuls intérêts.
"""

from collections import defaultdict
from datetime import date
from itertools import pairwise

SAVING_WINDOW = 6
MIN_HISTORY_MONTHS = 3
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


def measured_saving(balances: list[float], rate: float) -> float | None:
    """Apport mensuel moyen sur les SAVING_WINDOW derniers écarts, intérêts (taux
    annuel en fraction) retirés. None s'il n'y a qu'un mois (rien à mesurer)."""
    recent = balances[-(SAVING_WINDOW + 1):]
    if len(recent) < 2:
        return None
    diffs = [b - a * (1 + rate / 12) for a, b in pairwise(recent)]
    return sum(diffs) / len(diffs)


def split(total: float, weights: dict[int, float]) -> dict[int, float]:
    """Répartit `total` selon des poids positifs ; à parts égales si tous sont nuls."""
    positive = {k: max(w, 0.0) for k, w in weights.items()}
    s = sum(positive.values())
    if not positive:
        return {}
    if s <= 0:
        return {k: total / len(positive) for k in positive}
    return {k: total * w / s for k, w in positive.items()}


def choose_contributions(active_ids, planned_by_acc, measured_by_acc, balances,
                         history_months, planned_global, override):
    """Renvoie ({compte: apport mensuel}, source)."""
    has_accounts = any(planned_by_acc.get(a) is not None for a in active_ids)
    if override is not None:
        weights = ({a: planned_by_acc.get(a) or 0.0 for a in active_ids}
                   if has_accounts and sum(max(planned_by_acc.get(a) or 0, 0) for a in active_ids) > 0
                   else {a: balances.get(a, 0.0) for a in active_ids})
        return split(override, weights), "simulated"
    if has_accounts:
        return {a: planned_by_acc.get(a) or 0.0 for a in active_ids}, "accounts"
    if planned_global is not None and history_months < MIN_HISTORY_MONTHS:
        return split(planned_global, {a: balances.get(a, 0.0) for a in active_ids}), "planned"
    if any(measured_by_acc.get(a) is not None for a in active_ids):
        return {a: measured_by_acc.get(a) or 0.0 for a in active_ids}, "measured"
    return {a: 0.0 for a in active_ids}, "none"


def summarize(accounts, snapshots, goals, horizon: date,
              monthly_saving_override: float | None = None,
              planned_saving: float | None = None) -> dict:
    accounts_by_id = {a.id: a for a in accounts}
    active_ids = [a.id for a in accounts if getattr(a, "active", True)]
    planned_by_acc = {a.id: getattr(a, "monthly_contribution", None) for a in accounts}

    by_month: dict[date, dict[int, float]] = defaultdict(dict)
    for s in snapshots:
        if s.account_id in accounts_by_id:
            by_month[s.month][s.account_id] = s.balance

    # Historique : report du dernier solde connu de chaque compte
    actual, series = [], defaultdict(list)
    running: dict[int, float] = {}
    first = min(by_month) if by_month else None
    last = max(by_month) if by_month else None
    for m in month_range(first, last) if by_month else []:
        running.update(by_month.get(m, {}))
        for aid, bal in running.items():
            series[aid].append(bal)
        actual.append({"month": m, "total": round(sum(running.values()), 2), "projected": False})

    rate_of = {aid: accounts_by_id[aid].annual_rate / 100 for aid in accounts_by_id}
    measured_by_acc = {aid: measured_saving(series[aid], rate_of[aid]) for aid in series}
    latest = actual[-1]["total"] if actual else 0.0
    weighted = (sum(bal * rate_of[aid] for aid, bal in running.items()) / latest) if latest > 0 else 0.0

    contrib, source = choose_contributions(
        active_ids, planned_by_acc, measured_by_acc, running, len(actual),
        planned_saving, monthly_saving_override)

    # Projection par compte jusqu'à MAX_ETA_MONTHS (horizon affiché + ETA des objectifs)
    ids = list(dict.fromkeys([*running, *active_ids]))
    bal = {aid: running.get(aid, 0.0) for aid in ids}
    interest_12m = defaultdict(float)
    interest_h = defaultdict(float)
    full_month: dict[int, date] = {}
    unplaced: dict[int, float] = {}
    projected_at_h = dict(bal)
    start = last or date.today().replace(day=1)
    long_run = [(start, latest)]
    projected = []
    m = start
    for i in range(1, MAX_ETA_MONTHS + 1):
        m = add_months(m, 1)
        for aid in ids:
            interest = bal[aid] * rate_of[aid] / 12
            bal[aid] += interest
            if i <= 12:
                interest_12m[aid] += interest
            if m <= horizon:
                interest_h[aid] += interest
            c = contrib.get(aid, 0.0)
            ceiling = getattr(accounts_by_id[aid], "ceiling", None)
            if ceiling is not None and c > 0 and bal[aid] + c > ceiling:
                placed = max(0.0, ceiling - bal[aid])
                if aid not in full_month:
                    full_month[aid] = m
                    unplaced[aid] = c
                c = placed
            bal[aid] += c
        total = sum(bal.values())
        long_run.append((m, total))
        if m <= horizon:
            projected.append({"month": m, "total": round(total, 2), "projected": True})
            projected_at_h = dict(bal)

    measured_total = (sum(v for v in measured_by_acc.values() if v is not None)
                      if any(v is not None for v in measured_by_acc.values()) else None)

    by_account = []
    for aid in ids:
        a = accounts_by_id[aid]
        full = full_month.get(aid)
        full = full if full and full <= horizon else None
        by_account.append({
            "account_id": aid, "name": a.name, "kind": a.kind,
            "active": getattr(a, "active", True), "annual_rate": a.annual_rate,
            "balance": round(running.get(aid, 0.0), 2),
            "planned_contribution": planned_by_acc.get(aid),
            "measured_contribution": (round(measured_by_acc[aid], 2)
                                      if measured_by_acc.get(aid) is not None else None),
            "contribution": round(contrib.get(aid, 0.0), 2),
            "ceiling": getattr(a, "ceiling", None),
            "full_month": full,
            "unplaced": round(unplaced[aid], 2) if full else 0.0,
            "interest_12m": round(interest_12m[aid], 2),
            "interest_to_horizon": round(interest_h[aid], 2),
            "projected_balance": round(projected_at_h.get(aid, 0.0), 2),
        })

    return {
        "latest_total": latest,
        "latest_month": last,
        "monthly_saving": round(sum(contrib.values()), 2),
        "saving_source": source,
        "measured_saving": round(measured_total, 2) if measured_total is not None else None,
        "planned_monthly_saving": planned_saving,
        "history_months": len(actual),
        "min_history_months": MIN_HISTORY_MONTHS,
        "weighted_rate": round(weighted * 100, 2),
        "interest_12m": round(sum(interest_12m.values()), 2),
        "interest_to_horizon": round(sum(interest_h.values()), 2),
        "horizon": horizon,
        "months": actual + projected if actual else [],
        "by_account": by_account,
        "goals": [_goal(g, latest, next((mm for mm, t in long_run if t >= g.target_amount), None)
                        if actual else None) for g in goals],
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
