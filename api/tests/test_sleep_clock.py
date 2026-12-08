from datetime import date, datetime
from types import SimpleNamespace as NS

from app.services import health

TODAY = date(2026, 12, 8)


def night(day, start, end, score=None, hours=None):
    return NS(day=day, sleep_start=start, sleep_end=end, sleep_score=score, sleep_hours=hours)


def test_clock_minutes_crosses_midnight():
    assert health.clock_minutes(datetime(2026, 12, 7, 20, 0)) == 0
    assert health.clock_minutes(datetime(2026, 12, 7, 23, 30)) == 210
    assert health.clock_minutes(datetime(2026, 12, 8, 0, 15)) == 255
    assert health.clock_minutes(datetime(2026, 12, 8, 7, 0)) == 660
    assert health.hhmm_minutes("23:00") == 180
    assert health.hhmm_minutes("07:00") == 660
    assert health.hhmm_minutes("n'importe quoi") is None


def test_sleep_clock_bars_median_and_levels():
    rows = [
        night(date(2026, 12, 6), datetime(2026, 12, 5, 23, 0), datetime(2026, 12, 6, 7, 0), 85, 7.5),
        night(date(2026, 12, 7), datetime(2026, 12, 7, 0, 30), datetime(2026, 12, 7, 8, 0), 62),
        night(date(2026, 12, 8), datetime(2026, 12, 7, 22, 0), datetime(2026, 12, 8, 13, 0), 92),  # lever après midi
        night(date(2026, 11, 1), datetime(2026, 10, 31, 23, 0), datetime(2026, 11, 1, 7, 0), 70),  # trop vieux
        night(date(2026, 12, 5), None, None, 50),
    ]
    out = health.sleep_clock(rows, TODAY, "23:00", "07:00")
    assert [n["day"] for n in out["nights"]] == [date(2026, 12, 6), date(2026, 12, 7), date(2026, 12, 8)]
    a, b, c = out["nights"]
    assert (a["start_min"], a["end_min"], a["level"]) == (180, 660, 3)
    assert (b["start_min"], b["level"], b["hours"]) == (270, 1, 7.5)
    assert c["end_min"] == health.CLOCK_SPAN_MIN  # coupé à midi
    assert out["median_bed_min"] == 180
    assert out["median_bed"] == "23:00"
    assert out["target"]["bed_min"] == 180 and out["target"]["wake_min"] == 660
