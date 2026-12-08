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


# ------------------------------------------------------------------ apports par compte
def acc(id, rate, contribution=None, ceiling=None, active=True):
    return NS(id=id, name=f"C{id}", kind="livret", annual_rate=rate, active=active,
              monthly_contribution=contribution, ceiling=ceiling)


def snap(account_id, balance, month=date(2026, 12, 1)):
    return NS(account_id=account_id, month=month, balance=balance)


def test_contributions_per_account_count_their_own_rate():
    # 1 200 € par mois sur le compte à 12 %, rien sur le compte à 0 %
    accounts = [acc(1, 12.0, 1200), acc(2, 0.0, 0)]
    out = finance.summarize(accounts, [snap(1, 0), snap(2, 10_000)], [], HORIZON)
    assert out["saving_source"] == "accounts"
    assert out["monthly_saving"] == 1200
    c1 = next(b for b in out["by_account"] if b["account_id"] == 1)
    c2 = next(b for b in out["by_account"] if b["account_id"] == 2)
    # solde après 12 mois = 1 200 x (1,01^12 - 1) / 0,01 ; intérêts = solde - 12 apports
    assert c1["interest_12m"] == pytest.approx(1200 * (1.01 ** 12 - 1) / 0.01 - 12 * 1200, abs=0.01)
    assert c2["interest_12m"] == 0
    # au prorata des soldes, tout serait parti sur le compte à 0 % : aucun intérêt
    assert out["interest_12m"] > 600


def test_global_plan_ignored_once_accounts_have_contributions():
    accounts = [acc(1, 0.0, 300), acc(2, 0.0)]  # compte 2 non renseigné = 0
    out = finance.summarize(accounts, [snap(1, 0), snap(2, 0)], [], HORIZON, planned_saving=800)
    assert out["saving_source"] == "accounts"
    assert out["monthly_saving"] == 300


def test_legacy_global_plan_split_by_balance():
    accounts = [acc(1, 0.0), acc(2, 0.0)]
    out = finance.summarize(accounts, [snap(1, 3000), snap(2, 1000)], [], HORIZON, planned_saving=800)
    assert out["saving_source"] == "planned"
    contrib = {b["account_id"]: b["contribution"] for b in out["by_account"]}
    assert contrib == {1: 600, 2: 200}


def test_simulation_follows_contribution_split():
    accounts = [acc(1, 0.0, 100), acc(2, 0.0, 300)]
    out = finance.summarize(accounts, [snap(1, 0), snap(2, 0)], [], HORIZON, monthly_saving_override=800)
    assert out["saving_source"] == "simulated"
    contrib = {b["account_id"]: b["contribution"] for b in out["by_account"]}
    assert contrib == {1: 200, 2: 600}


def test_ceiling_stops_contribution():
    accounts = [acc(1, 0.0, 500, ceiling=1600)]
    out = finance.summarize(accounts, [snap(1, 1000)], [], HORIZON)
    c = out["by_account"][0]
    assert c["full_month"] == date(2027, 2, 1)  # 1 500 en janv., plafond touché en févr.
    assert c["unplaced"] == 500
    assert c["projected_balance"] == 1600


def test_measured_per_account_after_history():
    accounts = [acc(1, 0.0), acc(2, 0.0)]
    snapshots = [snap(1, 0), snap(2, 0),
                 snap(1, 100, date(2027, 1, 1)), snap(2, 50, date(2027, 1, 1))]
    out = finance.summarize(accounts, snapshots, [], HORIZON)
    assert out["saving_source"] == "measured"
    assert {b["account_id"]: b["measured_contribution"] for b in out["by_account"]} == {1: 100, 2: 50}


def test_archived_account_gets_no_contribution():
    accounts = [acc(1, 0.0, 200, active=False), acc(2, 0.0, 100)]
    out = finance.summarize(accounts, [snap(1, 500), snap(2, 0)], [], HORIZON)
    assert out["monthly_saving"] == 100
    assert out["latest_total"] == 500
