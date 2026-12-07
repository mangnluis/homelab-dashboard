from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import GarminDaily
from ..schemas import GarminDailyOut

router = APIRouter(prefix="/garmin", tags=["garmin"])


@router.get("/daily", response_model=list[GarminDailyOut])
def daily(days: int = Query(14, ge=1, le=365), db: Session = Depends(get_db)):
    since = date.today() - timedelta(days=days - 1)
    stmt = select(GarminDaily).where(GarminDaily.day >= since).order_by(GarminDaily.day)
    return db.scalars(stmt).all()
