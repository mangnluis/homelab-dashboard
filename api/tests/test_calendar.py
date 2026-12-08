from datetime import date, timedelta

from app.services import calendar as cal

TODAY = date(2026, 12, 8)


def d(n):
    """n jours avant aujourd'hui."""
    return TODAY - timedelta(days=n)


def test_readiness_levels_follow_garmin_bounds():
    assert [cal.level(v, cal.READINESS_BOUNDS) for v in (0, 24, 25, 49, 50, 74, 75, 94, 95, 100)] == \
        [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]
    assert cal.level(None, cal.READINESS_BOUNDS) is None


def test_calendar_has_365_days_ending_today():
    out = cal.year_calendar("readiness", {TODAY: 80}, TODAY)
    assert len(out["days"]) == 365
    assert out["days"][-1] == {"day": TODAY, "value": 80, "level": 3}
    assert out["days"][0]["day"] == d(364)
    assert out["days"][0]["level"] is None  # jour sans donnée : distinct du palier 0


def test_streak_not_broken_by_pending_today():
    values = {d(1): 80, d(2): 90, d(3): 76, d(4): 40, d(10): 80, d(11): 85, d(12): 99, d(13): 96, d(14): 95}
    out = cal.year_calendar("readiness", values, TODAY)
    assert out["current_streak"] == 3  # aujourd'hui pas encore de score
    assert out["best_streak"] == 5
    assert out["best_streak_end"] == d(10)


def test_low_score_today_breaks_streak():
    out = cal.year_calendar("readiness", {TODAY: 30, d(1): 80}, TODAY)
    assert out["current_streak"] == 0
    assert out["best_streak"] == 1


def test_gym_calendar():
    values = {TODAY: 1, d(1): 2, d(3): 1}
    out = cal.year_calendar("gym", values, TODAY)
    assert out["current_streak"] == 2
    assert out["hit_days"] == 3
    assert out["days"][-2] == {"day": d(1), "value": 2, "level": 4}
    assert out["days"][-3]["level"] == 0


def test_gym_rest_today_keeps_yesterday_streak():
    out = cal.year_calendar("gym", {d(1): 1, d(2): 1}, TODAY)
    assert out["current_streak"] == 2
