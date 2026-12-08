import os

import pytest
from pydantic import ValidationError

from app.schemas_training import Change, DailyData, PlanItem, ProgramData
from app.services.training import wins
from app.services.training_library import LIBRARY, MUSCLES

DB = os.environ.get("TEST_DATABASE_URL")


# ------------------------------------------------------------------ règles pures
def test_last_write_wins():
    assert wins(None, 5)
    assert wins(5, 6)
    assert wins(5, 5)  # renvoi du même changement : sans effet
    assert not wins(6, 5)


def test_reps_are_a_range_of_ints_never_dates():
    item = PlanItem(id="a", exercise_id="lib:leg-extension", reps_min=12, reps_max=9)
    assert (item.reps_min, item.reps_max) == (9, 12)  # remis dans l'ordre
    with pytest.raises(ValidationError):
        PlanItem(id="a", exercise_id="x", reps_min="2026-12-09")


def test_plan_defaults():
    item = PlanItem(id="a", exercise_id="x")
    assert (item.sets, item.reps_min, item.reps_max, item.rest_s) == (3, 8, 12, 120)


def test_daily_scores_are_1_to_5():
    DailyData(day="2026-12-08", sleep=5, stress=1)
    with pytest.raises(ValidationError):
        DailyData(day="2026-12-08", sleep=6)


def test_program_status():
    with pytest.raises(ValidationError):
        ProgramData(name="X", status="supprimé")


def test_library_is_consistent():
    slugs = [row[0] for row in LIBRARY]
    assert len(slugs) == len(set(slugs)), "slug en double"
    assert len(LIBRARY) >= 100
    for slug, name, muscles, _eq, kind in LIBRARY:
        assert kind in ("muscu", "cardio"), slug
        assert muscles and all(m in MUSCLES for m in muscles), slug
    assert any(kind == "cardio" for *_x, kind in LIBRARY)


# ------------------------------------------------------------------ synchro (Postgres)
needs_db = pytest.mark.skipif(not DB, reason="TEST_DATABASE_URL non défini")


@pytest.fixture
def db():
    from app import models, models_training  # noqa: F401
    from app.db import Base, SessionLocal, engine

    Base.metadata.drop_all(engine, tables=[m.__table__ for m in models_training.SYNC_MODELS.values()])
    Base.metadata.create_all(engine)
    with SessionLocal() as session:
        yield session


def ch(type_, id_, ts, deleted=False, **data):
    return Change(type=type_, id=id_, updated_at=ts, deleted=deleted, data=data)


@needs_db
def test_sync_roundtrip(db):
    from app.services import training

    added = training.seed_library(db)
    assert added == len(LIBRARY)
    assert training.seed_library(db) == 0  # relançable

    res = training.apply_changes(db, [
        # la série arrive avant sa séance dans le lot : réordonnée
        ch("set", "s1", 10, workout_id="w1", exercise_id="lib:leg-extension", load_kg=80, reps=12),
        ch("workout", "w1", 10, day="2026-12-08"),
        ch("daily", "2026-12-08", 10, day="2026-12-08", weight=74.2, sleep=4),
    ])
    db.commit()
    assert [r.status for r in res] == ["applied"] * 3

    cursor, ent = training.pull(db, 0)
    assert len(ent["exercise"]) == len(LIBRARY)
    assert ent["set"][0]["load_kg"] == 80

    # modification plus ancienne : ignorée ; plus récente : appliquée
    stale = training.apply_changes(db, [ch("set", "s1", 5, workout_id="w1", exercise_id="lib:leg-extension", load_kg=1)])
    fresh = training.apply_changes(db, [ch("set", "s1", 20, workout_id="w1", exercise_id="lib:leg-extension", load_kg=85)])
    db.commit()
    assert stale[0].status == "stale" and fresh[0].status == "applied"

    # incrémental : seulement ce qui a changé depuis le curseur
    cursor2, ent2 = training.pull(db, cursor)
    assert [s["load_kg"] for s in ent2["set"]] == [85]
    assert ent2["exercise"] == []

    # supprimer la séance supprime ses séries (propagé comme suppressions)
    training.apply_changes(db, [ch("workout", "w1", 30, deleted=True)])
    db.commit()
    _, ent3 = training.pull(db, cursor2)
    assert ent3["set"][0]["deleted"] and ent3["workout"][0]["deleted"]
    _, full = training.pull(db, 0)
    assert full["set"] == [] and full["workout"] == []


@needs_db
def test_invalid_change_is_rejected_not_fatal(db):
    from app.services import training

    res = training.apply_changes(db, [
        ch("daily", "2026-12-08", 1, day="2026-12-08", sleep=9),
        ch("daily", "2026-12-07", 1, day="2026-12-06"),
        ch("daily", "2026-12-05", 1, day="2026-12-05", sleep=3),
    ])
    assert [r.status for r in res] == ["rejected", "rejected", "applied"]


@needs_db
def test_one_active_program(db):
    from app.models_training import TrProgram
    from app.services import training

    training.apply_changes(db, [ch("program", "p1", 1, name="Phase 1", status="active")])
    training.apply_changes(db, [ch("program", "p2", 2, name="Phase 2", status="active")])
    db.commit()
    assert db.get(TrProgram, "p1").status == "archived"  # archivé, jamais supprimé
    assert db.get(TrProgram, "p2").status == "active"
