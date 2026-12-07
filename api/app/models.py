from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


# ---------------------------------------------------------------- Tâches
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


# ---------------------------------------------------------------- Garmin
class GarminDaily(Base):
    """Un résumé par jour, alimenté par le worker."""

    __tablename__ = "garmin_daily"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    steps: Mapped[int | None]
    resting_hr: Mapped[int | None]
    sleep_hours: Mapped[float | None]
    body_battery_max: Mapped[int | None]
    stress_avg: Mapped[int | None]


class GarminActivity(Base):
    """Une activité Garmin (salle, rando, course...). id = activityId Garmin."""

    __tablename__ = "garmin_activities"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    start_time: Mapped[datetime] = mapped_column(DateTime, index=True)  # heure locale
    type_key: Mapped[str] = mapped_column(String(60))
    name: Mapped[str | None] = mapped_column(String(200), default=None)
    duration_min: Mapped[float | None] = mapped_column(Float, default=None)
    distance_km: Mapped[float | None] = mapped_column(Float, default=None)
    elevation_gain_m: Mapped[float | None] = mapped_column(Float, default=None)
    avg_hr: Mapped[int | None] = mapped_column(default=None)
    calories: Mapped[int | None] = mapped_column(default=None)


# ---------------------------------------------------------------- Projets dev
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


# ---------------------------------------------------------------- Business
class Lead(Base):
    __tablename__ = "leads"

    id: Mapped[int] = mapped_column(primary_key=True)
    company: Mapped[str] = mapped_column(String(200))
    siren: Mapped[str | None] = mapped_column(String(9), unique=True, default=None)
    segment: Mapped[str | None] = mapped_column(String(60), default=None)  # type de lead
    naf: Mapped[str | None] = mapped_column(String(6), default=None)
    contact_name: Mapped[str | None] = mapped_column(String(150), default=None)
    email: Mapped[str | None] = mapped_column(String(200), default=None)
    phone: Mapped[str | None] = mapped_column(String(40), default=None)
    website: Mapped[str | None] = mapped_column(String(200), default=None)
    address: Mapped[str | None] = mapped_column(String(300), default=None)
    postal_code: Mapped[str | None] = mapped_column(String(10), default=None)
    city: Mapped[str | None] = mapped_column(String(120), default=None)
    source: Mapped[str] = mapped_column(String(30), default="manual")
    status: Mapped[str] = mapped_column(String(20), default="new", index=True)
    next_action: Mapped[str | None] = mapped_column(Text, default=None)
    next_action_date: Mapped[date | None] = mapped_column(Date, default=None)
    notes: Mapped[str | None] = mapped_column(Text, default=None)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    activities: Mapped[list["LeadActivity"]] = relationship(
        back_populates="lead",
        cascade="all, delete-orphan",
        order_by="desc(LeadActivity.id)",
    )


class LeadActivity(Base):
    """Historique d'un lead : note, appel, mail, rdv, changement de statut."""

    __tablename__ = "lead_activities"

    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="note")
    content: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    lead: Mapped[Lead] = relationship(back_populates="activities")


# ---------------------------------------------------------------- Finances
class FinanceAccount(Base):
    """Un support d'épargne (Livret Jeune, assurance-vie, PEE...). Aucun numéro de compte."""

    __tablename__ = "finance_accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    kind: Mapped[str] = mapped_column(String(30), default="livret")
    annual_rate: Mapped[float] = mapped_column(Float, default=0.0)  # en %
    active: Mapped[bool] = mapped_column(Boolean, default=True)

    snapshots: Mapped[list["FinanceSnapshot"]] = relationship(
        back_populates="account", cascade="all, delete-orphan"
    )


class FinanceSnapshot(Base):
    """Solde d'un compte pour un mois donné (month = 1er du mois)."""

    __tablename__ = "finance_snapshots"
    __table_args__ = (UniqueConstraint("account_id", "month"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    account_id: Mapped[int] = mapped_column(
        ForeignKey("finance_accounts.id", ondelete="CASCADE"), index=True
    )
    month: Mapped[date] = mapped_column(Date)
    balance: Mapped[float] = mapped_column(Float)

    account: Mapped[FinanceAccount] = relationship(back_populates="snapshots")


class FinanceGoal(Base):
    __tablename__ = "finance_goals"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    target_amount: Mapped[float] = mapped_column(Float)
    target_date: Mapped[date | None] = mapped_column(Date, default=None)
