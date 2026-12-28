from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    JSON,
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
    # Activité de la journée
    steps: Mapped[int | None]
    steps_goal: Mapped[int | None]
    distance_m: Mapped[float | None]
    active_kcal: Mapped[float | None]
    floors: Mapped[float | None]
    intensity_moderate: Mapped[int | None]
    intensity_vigorous: Mapped[int | None]
    resting_hr: Mapped[int | None]
    stress_avg: Mapped[int | None]
    stress_max: Mapped[int | None]
    # Body Battery
    body_battery_max: Mapped[int | None]
    body_battery_current: Mapped[int | None]  # dernière valeur mesurée (fin de journée pour les jours passés)
    bb_lowest: Mapped[int | None]
    bb_charged: Mapped[int | None]
    bb_drained: Mapped[int | None]
    # Sommeil (nuit qui se termine ce jour-là)
    sleep_hours: Mapped[float | None]
    sleep_score: Mapped[int | None]
    sleep_deep_h: Mapped[float | None]
    sleep_light_h: Mapped[float | None]
    sleep_rem_h: Mapped[float | None]
    sleep_awake_h: Mapped[float | None]
    sleep_start: Mapped[datetime | None] = mapped_column(DateTime, default=None)  # heure locale
    sleep_end: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    spo2_avg: Mapped[float | None]
    respiration_avg: Mapped[float | None]
    # VFC (HRV) nocturne
    hrv_last_night: Mapped[float | None]
    hrv_weekly_avg: Mapped[float | None]
    hrv_status: Mapped[str | None] = mapped_column(String(30), default=None)
    hrv_baseline_low: Mapped[float | None]
    hrv_baseline_high: Mapped[float | None]
    # Training Readiness : score le plus récent (recalculé par la montre après une
    # activité) + score du réveil, gardé à part pour comparaison
    readiness_score: Mapped[int | None]
    readiness_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)  # heure locale
    readiness_context: Mapped[str | None] = mapped_column(String(40), default=None)
    readiness_wake_score: Mapped[int | None]
    readiness_level: Mapped[str | None] = mapped_column(String(30), default=None)
    readiness_feedback: Mapped[str | None] = mapped_column(String(80), default=None)
    recovery_time_min: Mapped[int | None]
    readiness_sleep_pct: Mapped[int | None]
    readiness_recovery_pct: Mapped[int | None]
    readiness_acwr_pct: Mapped[int | None]
    readiness_hrv_pct: Mapped[int | None]
    readiness_stress_pct: Mapped[int | None]
    # Statut d'entraînement & charge
    training_status: Mapped[str | None] = mapped_column(String(60), default=None)
    acute_load: Mapped[float | None]
    chronic_load: Mapped[float | None]
    acwr: Mapped[float | None]
    vo2max: Mapped[float | None]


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
    max_hr: Mapped[int | None] = mapped_column(default=None)
    calories: Mapped[int | None] = mapped_column(default=None)
    avg_speed_ms: Mapped[float | None] = mapped_column(Float, default=None)
    avg_power: Mapped[float | None] = mapped_column(Float, default=None)
    cadence: Mapped[float | None] = mapped_column(Float, default=None)
    aerobic_te: Mapped[float | None] = mapped_column(Float, default=None)
    anaerobic_te: Mapped[float | None] = mapped_column(Float, default=None)
    training_load: Mapped[float | None] = mapped_column(Float, default=None)
    te_label: Mapped[str | None] = mapped_column(String(40), default=None)
    vo2max: Mapped[float | None] = mapped_column(Float, default=None)
    hr_z1_s: Mapped[float | None] = mapped_column(Float, default=None)
    hr_z2_s: Mapped[float | None] = mapped_column(Float, default=None)
    hr_z3_s: Mapped[float | None] = mapped_column(Float, default=None)
    hr_z4_s: Mapped[float | None] = mapped_column(Float, default=None)
    hr_z5_s: Mapped[float | None] = mapped_column(Float, default=None)


class GarminRaw(Base):
    """Réponses brutes de Garmin (debug + données ponctuelles : prédictions de
    course, records, endurance score...). Permet de corriger le parsing sans
    re-télécharger."""

    __tablename__ = "garmin_raw"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    kind: Mapped[str] = mapped_column(String(40), primary_key=True)
    payload: Mapped[dict | list | None] = mapped_column(JSON, default=None)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# kind de la ligne garmin_raw écrite par le worker à chaque synchro qui a reçu des
# données : heure de « dernière mise à jour » et marqueur « historique initial fait ».
GARMIN_SYNC_KIND = "sync"


class SyncRequest(Base):
    """Demande de synchro Garmin faite depuis l'app (bouton « Synchroniser »).
    L'API l'écrit, le worker la traite : seul le worker a les jetons Garmin."""

    __tablename__ = "sync_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    ok: Mapped[bool | None] = mapped_column(Boolean, default=None)
    message: Mapped[str | None] = mapped_column(Text, default=None)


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
    # Apport mensuel prévu sur ce compte (null = non renseigné) : la projection
    # applique le taux de chaque compte à son propre apport
    monthly_contribution: Mapped[float | None] = mapped_column(Float, default=None)
    # Plafond de versement (Livret A 22 950 €...) : au-delà, l'apport n'est plus placé
    ceiling: Mapped[float | None] = mapped_column(Float, default=None)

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


class FinanceSettings(Base):
    """Réglages finances (une seule ligne, id = 1)."""

    __tablename__ = "finance_settings"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Épargne mensuelle prévue : utilisée pour la projection tant que l'historique
    # compte moins de MIN_HISTORY_MONTHS mois (l'écart entre mois n'est pas fiable)
    planned_monthly_saving: Mapped[float | None] = mapped_column(Float, default=None)


# ---------------------------------------------------------------- Veille
class VeillePick(Base):
    """Outil proposé un jour donné. L'historique évite de reproposer le même."""

    __tablename__ = "veille_picks"
    __table_args__ = (UniqueConstraint("day", "category"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    category: Mapped[str] = mapped_column(String(20))
    url: Mapped[str] = mapped_column(Text)
    article: Mapped[dict] = mapped_column(JSON)
