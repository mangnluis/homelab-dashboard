from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text, default=None)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    due_date: Mapped[date | None] = mapped_column(Date, default=None)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class GarminDaily(Base):
    """Un résumé par jour, alimenté par le worker."""

    __tablename__ = "garmin_daily"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    steps: Mapped[int | None]
    resting_hr: Mapped[int | None]
    sleep_hours: Mapped[float | None]
    body_battery_max: Mapped[int | None]
    stress_avg: Mapped[int | None]


class Project(Base):
    """Projets dev suivis ; repo = 'owner/name' pour la synchro GitHub."""

    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    repo: Mapped[str | None] = mapped_column(String(200), default=None)
    status: Mapped[str] = mapped_column(String(20), default="idea")
    next_step: Mapped[str | None] = mapped_column(Text, default=None)
    open_issues: Mapped[int | None] = mapped_column(default=None)
    last_push_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
