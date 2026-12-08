"""Synchro de l'onglet Entraînement : application des changements envoyés par le
téléphone (la dernière modification gagne) et lecture de ce qui a changé."""

import time
from datetime import date

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models_training import SYNC_MODELS, SYNC_SEQ, TrExercise, TrProgram, TrSet
from ..schemas_training import DATA_SCHEMAS, Change, ChangeResult
from .training_library import LIBRARY

# Ordre d'application dans un lot : un exercice créé hors ligne arrive avant les
# séries qui le citent, une séance avant ses séries
APPLY_ORDER = {"exercise": 0, "program": 1, "workout": 2, "set": 3, "daily": 4}


def now_ms() -> int:
    return int(time.time() * 1000)


def wins(stored_updated_at: int | None, incoming_updated_at: int) -> bool:
    """La dernière modification gagne. À égalité, le client gagne (renvoi du même
    changement après une coupure : sans effet visible)."""
    return stored_updated_at is None or incoming_updated_at >= stored_updated_at


def next_seq(db: Session) -> int:
    return db.scalar(select(SYNC_SEQ.next_value()))


def serialize(obj) -> dict:
    out = {}
    for col in obj.__table__.columns:
        v = getattr(obj, col.name)
        out[col.name] = v.isoformat() if isinstance(v, date) else v
    return out


def _archive_other_programs(db: Session, keep_id: str) -> None:
    """Un seul programme actif : activer un programme archive l'ancien (jamais supprimé)."""
    ts = now_ms()
    for prog in db.scalars(select(TrProgram).where(TrProgram.status == "active", TrProgram.id != keep_id)):
        prog.status = "archived"
        prog.archived_at = ts
        prog.updated_at = ts
        prog.seq = next_seq(db)


def _cascade_workout_delete(db: Session, workout_id: str, ts: int) -> None:
    for s in db.scalars(select(TrSet).where(TrSet.workout_id == workout_id, TrSet.deleted.is_(False))):
        s.deleted = True
        s.updated_at = max(s.updated_at or 0, ts)
        s.seq = next_seq(db)


def apply_change(db: Session, change: Change) -> ChangeResult:
    model = SYNC_MODELS[change.type]
    result = lambda status, reason=None: ChangeResult(type=change.type, id=change.id, status=status, reason=reason)  # noqa: E731

    obj = db.get(model, change.id)
    if obj is not None and not wins(obj.updated_at, change.updated_at):
        return result("stale")

    if change.deleted:
        if obj is None:
            return result("applied")  # rien à supprimer
        obj.deleted = True
        if change.type == "workout":
            _cascade_workout_delete(db, change.id, change.updated_at)
    else:
        try:
            data = DATA_SCHEMAS[change.type].model_validate(change.data).model_dump()
        except ValidationError as e:
            first = e.errors()[0]
            return result("rejected", f"{'.'.join(map(str, first['loc']))} : {first['msg']}")
        if change.type == "daily" and data["day"].isoformat() != change.id:
            return result("rejected", "id du suivi quotidien = sa date ISO")
        if obj is None:
            obj = model(id=change.id)
            db.add(obj)
        for field, value in data.items():
            setattr(obj, field, value)
        obj.deleted = False
        if change.type == "program" and obj.status == "active":
            _archive_other_programs(db, change.id)

    obj.updated_at = change.updated_at
    obj.seq = next_seq(db)
    return result("applied")


def apply_changes(db: Session, changes: list[Change]) -> list[ChangeResult]:
    ordered = sorted(changes, key=lambda c: (APPLY_ORDER[c.type], c.updated_at))
    results = []
    for change in ordered:
        results.append(apply_change(db, change))
        db.flush()
    return results


def pull(db: Session, since: int) -> tuple[int, dict[str, list[dict]]]:
    """Tout ce qui a changé après `since` (suppressions comprises). since = 0 :
    l'état complet, sans les objets supprimés."""
    entities: dict[str, list[dict]] = {}
    cursor = since
    for name, model in SYNC_MODELS.items():
        q = select(model).where(model.seq > since)
        if since == 0:
            q = q.where(model.deleted.is_(False))
        entities[name] = [serialize(o) for o in db.scalars(q.order_by(model.seq))]
        top = db.scalar(select(func.max(model.seq)))
        cursor = max(cursor, top or 0)
    return cursor, entities


def seed_library(db: Session) -> int:
    """Ajoute les exercices pré-remplis manquants. Ne touche jamais à un exercice
    existant (favori, notes ou nom modifiés dans l'app sont conservés)."""
    existing = set(db.scalars(select(TrExercise.id).where(TrExercise.id.like("lib:%"))))
    added = 0
    for slug, name, muscles, equipment, kind in LIBRARY:
        ex_id = f"lib:{slug}"
        if ex_id in existing:
            continue
        db.add(TrExercise(
            id=ex_id, name=name, muscles=list(muscles), equipment=equipment, kind=kind,
            custom=False, favorite=False, updated_at=0, deleted=False, seq=next_seq(db),
        ))
        added += 1
    db.commit()
    return added

