import pytest
from pydantic import ValidationError

from app.schemas import FinanceSettingsIn, SnapshotBatch
from app.services.money import parse_amount


@pytest.mark.parametrize("raw, expected", [
    ("1200", 1200.0),
    ("1 200", 1200.0),
    ("1 200", 1200.0),          # espace insécable
    ("1 200", 1200.0),          # fine insécable (Intl fr-FR)
    ("1200,50 €", 1200.5),
    ("1 200,50€", 1200.5),
    ("€ 350", 350.0),
    ("350 EUR", 350.0),
    ("1.200,50", 1200.5),
    ("1.200", 1200.0),
    ("12.5", 12.5),
    ("-350", -350.0),
    ("−350", -350.0),           # signe moins typographique
    ("  42  ", 42.0),
    (1500, 1500.0),
    (99.9, 99.9),
])
def test_parse_amount_formats(raw, expected):
    assert parse_amount(raw) == pytest.approx(expected)


@pytest.mark.parametrize("raw", ["", "   ", "€", None])
def test_parse_amount_empty(raw):
    assert parse_amount(raw) is None


@pytest.mark.parametrize("raw", ["abc", "12a", "1,2,3", "--5", True])
def test_parse_amount_invalid(raw):
    with pytest.raises(ValueError):
        parse_amount(raw)


def test_snapshot_accepts_french_amounts():
    batch = SnapshotBatch.model_validate(
        {"month": "2026-12-15", "balances": [{"account_id": 1, "balance": "1 650,50 €"}]})
    assert batch.balances[0].balance == 1650.5
    assert batch.month.day == 1


def test_snapshot_rejects_garbage_with_message():
    with pytest.raises(ValidationError, match="illisible"):
        SnapshotBatch.model_validate({"month": "2026-12-01", "balances": [{"account_id": 1, "balance": "beaucoup"}]})


def test_settings_empty_means_null():
    assert FinanceSettingsIn.model_validate({"planned_monthly_saving": ""}).planned_monthly_saving is None
    assert FinanceSettingsIn.model_validate({"planned_monthly_saving": "1 000"}).planned_monthly_saving == 1000
