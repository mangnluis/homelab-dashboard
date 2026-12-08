from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import config
from ..db import get_db
from ..models import GARMIN_SYNC_KIND, GarminActivity, GarminDaily, GarminRaw, SyncRequest
from ..schemas import ActivityOut, SportSummary, SyncStatus
from ..services import health, sport

router = APIRouter(prefix="/sport", tags=["sport"])

DISPLAY_WEEKS = 12
STREAK_WEEKS = 52


@router.get("/summary", response_model=SportSummary)
def summary(db: Session = Depends(get_db)):
    today = date.today()
    since = sport.week_start(today) - timedelta(weeks=STREAK_WEEKS - 1)
    activities = db.scalars(
        select(GarminActivity).where(GarminActivity.start_time >= datetime.combine(since, datetime.min.time()))
    ).all()

    weeks = sport.weekly_stats(
        activities, today, STREAK_WEEKS, config.GYM_ACTIVITY_TYPES, config.HIKE_ACTIVITY_TYPES
    )

    today_row = db.get(GarminDaily, today)
    baseline = db.scalar(
        select(func.avg(GarminDaily.resting_hr)).where(
            GarminDaily.day >= today - timedelta(days=30), GarminDaily.day < today
        )
    )
    recent = sorted(activities, key=lambda a: a.start_time, reverse=True)[:10]

    return {
        "goal": config.GYM_WEEKLY_GOAL,
        "gym_this_week": weeks[-1]["gym_sessions"],
        "streak_weeks": sport.streak(weeks, config.GYM_WEEKLY_GOAL),
        "readiness": sport.readiness(today_row, float(baseline) if baseline else None),
        "today": today_row,
        "weeks": weeks[-DISPLAY_WEEKS:],
        "recent": recent,
    }


@router.get("/activities", response_model=list[ActivityOut])
def activities(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db)):
    since = datetime.combine(date.today() - timedelta(days=days - 1), datetime.min.time())
    stmt = (
        select(GarminActivity)
        .where(GarminActivity.start_time >= since)
        .order_by(GarminActivity.start_time.desc())
    )
    return db.scalars(stmt).all()


HEALTH_DAYS = 180
SNAPSHOT_KINDS = ("race_predictions", "endurance_score", "hill_score", "fitness_age", "personal_records")


@router.get("/health")
def health_summary(db: Session = Depends(get_db)):
    """Tout l'onglet Santé : forme, sommeil, récup, charge, course, activité, insights."""
    since = date.today() - timedelta(days=HEALTH_DAYS)
    rows = db.scalars(select(GarminDaily).where(GarminDaily.day >= since).order_by(GarminDaily.day)).all()
    activities = db.scalars(
        select(GarminActivity).where(
            GarminActivity.start_time >= datetime.combine(date.today() - timedelta(weeks=12), datetime.min.time())
        )
    ).all()
    snapshots = {}
    for kind in SNAPSHOT_KINDS:
        raw = db.scalar(select(GarminRaw).where(GarminRaw.kind == kind).order_by(GarminRaw.day.desc()).limit(1))
        snapshots[kind] = raw.payload if raw else None
    out = health.build(rows, activities, snapshots, config.SLEEP_GOAL_H)
    out["last_sync_at"] = _last_sync_at(db)
    out["device_sync_at"] = _device_sync_at(db)
    return out


# ------------------------------------------------------------------ synchro
def _last_sync_at(db: Session) -> datetime | None:
    """Dernière synchro serveur ↔ Garmin ayant reçu des données (écrite par le worker)."""
    return db.scalar(select(func.max(GarminRaw.fetched_at)).where(GarminRaw.kind == GARMIN_SYNC_KIND))


def _device_sync_at(db: Session) -> datetime | None:
    """Dernier envoi de la montre vers Garmin Connect : tant qu'il n'a pas lieu,
    les pas récents n'existent pas côté Garmin, quelle que soit notre synchro."""
    raw = db.scalar(select(GarminRaw).where(GarminRaw.kind == "stats").order_by(GarminRaw.day.desc()).limit(1))
    value = raw.payload.get("lastSyncTimestampGMT") if raw and isinstance(raw.payload, dict) else None
    try:
        return datetime.fromisoformat(value).replace(tzinfo=timezone.utc) if value else None
    except ValueError:
        return None


def _request_out(req: SyncRequest | None) -> dict | None:
    if req is None:
        return None
    if req.finished_at is not None:
        state = "done" if req.ok else ("expired" if req.message == "Demande expirée" else "error")
    elif req.started_at is not None:
        state = "running"
    elif datetime.now(timezone.utc) - req.requested_at > config.SYNC_REQUEST_TTL:
        state = "expired"  # le worker ne l'a jamais prise en charge
    else:
        state = "pending"
    return {"id": req.id, "state": state, "requested_at": req.requested_at,
            "finished_at": req.finished_at, "message": req.message}


def _sync_status(db: Session, req: SyncRequest | None) -> dict:
    return {"request": _request_out(req), "last_sync_at": _last_sync_at(db),
            "device_sync_at": _device_sync_at(db)}


@router.get("/sync", response_model=SyncStatus)
def sync_status(db: Session = Depends(get_db)):
    """État de la dernière demande de synchro (le front l'interroge pendant la synchro)."""
    req = db.scalar(select(SyncRequest).order_by(SyncRequest.id.desc()).limit(1))
    return _sync_status(db, req)


@router.post("/sync", response_model=SyncStatus, status_code=202)
def request_sync(db: Session = Depends(get_db)):
    """Demande une synchro Garmin immédiate, exécutée par le worker sous ~10 s.
    Si une demande est déjà en attente ou en cours, on la renvoie au lieu d'en créer une."""
    since = datetime.now(timezone.utc) - config.SYNC_REQUEST_TTL
    req = db.scalar(
        select(SyncRequest)
        .where(SyncRequest.finished_at.is_(None), SyncRequest.requested_at >= since)
        .order_by(SyncRequest.id.desc()).limit(1)
    )
    if req is None:
        req = SyncRequest()
        db.add(req)
        db.commit()
        db.refresh(req)
    return _sync_status(db, req)


@router.get("/raw/{kind}")
def raw(kind: str, day: date | None = None, db: Session = Depends(get_db)):
    """Réponse brute de Garmin (debug du parsing). Ex. /api/sport/raw/training_status"""
    stmt = select(GarminRaw).where(GarminRaw.kind == kind)
    stmt = stmt.where(GarminRaw.day == day) if day else stmt.order_by(GarminRaw.day.desc())
    row = db.scalar(stmt.limit(1))
    if row is None:
        raise HTTPException(404, "Aucune donnée brute pour ce type")
    return {"day": row.day, "kind": row.kind, "payload": row.payload}
