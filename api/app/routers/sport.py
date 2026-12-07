from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import config
from ..db import get_db
from ..models import GarminActivity, GarminDaily
from ..schemas import ActivityOut, SportSummary
from ..services import sport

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
