from datetime import date
from types import SimpleNamespace as NS

import pytest

from app.services import finance

HORIZON = date(2027, 12, 1)
ACCOUNTS = [NS(id=1, name="Livret A", kind="livret", annual_rate=0.0)]


def snaps(*totals, start=date(2026, 10, 1)):
    return [NS(account_id=1, month=finance.add_months(start, i), balance=t) for i, t in enumerate(totals)]


def run(snapshots, **kw):
    return finance.summarize(ACCOUNTS, snapshots, [], HORIZON, **kw)


def test_one_month_without_plan_is_flat():
    out = run(snaps(1000))
    assert out["monthly_saving"] == 0
    assert out["saving_source"] == "none"
    assert out["measured_saving"] is None
    assert all(m["total"] == 1000 for m in out["months"])


def test_one_month_uses_planned_saving():
    out = run(snaps(1000), planned_saving=500)
    assert out["saving_source"] == "planned"
    assert out["monthly_saving"] == 500
    projected = [m for m in out["months"] if m["projected"]]
    assert projected[0]["total"] == 1500
    assert projected[2]["total"] == 2500


def test_planned_wins_until_three_months():
    out = run(snaps(1000, 1100), planned_saving=400)
    assert out["history_months"] == 2
    assert out["saving_source"] == "planned"
    assert out["monthly_saving"] == 400
    assert out["measured_saving"] == 100  # mesurée quand même, pour comparaison


def test_measured_from_three_months():
    out = run(snaps(1000, 1300, 1600), planned_saving=50)
    assert out["saving_source"] == "measured"
    assert out["monthly_saving"] == 300


def test_simulation_overrides_everything():
    out = run(snaps(1000, 1300, 1600), planned_saving=50, monthly_saving_override=1200)
    assert out["saving_source"] == "simulated"
    assert out["monthly_saving"] == 1200


def test_no_snapshot_still_reports_plan():
    out = run([], planned_saving=300)
    assert out["months"] == []
    assert out["saving_source"] == "planned"
    assert out["monthly_saving"] == 300


def test_measured_saving_removes_interest():
    # 1 200 € à 12 %/an = 12 € d'intérêts le premier mois
    assert finance.measured_saving([1200, 1312], 0.12) == pytest.approx(100)
    assert finance.measured_saving([1200], 0.12) is None


def test_goal_eta_uses_planned_saving():
    goal = NS(id=1, name="Matelas", target_amount=3000, target_date=date(2027, 6, 1))
    out = finance.summarize(ACCOUNTS, snaps(1000), [goal], HORIZON, planned_saving=500)
    g = out["goals"][0]
    assert g["eta"] == date(2027, 2, 1)  # 1000 + 4 x 500
    assert g["on_track"] is True
