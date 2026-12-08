from datetime import date, datetime
from typing import Annotated, ClassVar, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator

from .services.money import parse_amount

ORM = ConfigDict(from_attributes=True)


def _amount(value):
    """« 1 200,50 € » -> 1200.5 ; une saisie illisible donne une 422 lisible."""
    try:
        return parse_amount(value)
    except ValueError as exc:
        raise ValueError(str(exc)) from None


# Montant en euros, saisi à la française ou en nombre JSON
Amount = Annotated[float, BeforeValidator(_amount)]
# Idem, une saisie vide donne null
OptionalAmount = Annotated[float | None, BeforeValidator(_amount)]


class PatchModel(BaseModel):
    """Corps d'un PATCH : un champ absent n'est pas modifié. `null` n'est accepté
    que pour les colonnes nullables ; sur les autres (NOT_NULL), il donne une 422
    au lieu d'une erreur 500 renvoyée par Postgres."""

    NOT_NULL: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def _reject_null(self):
        bad = sorted(f for f in self.NOT_NULL & self.model_fields_set if getattr(self, f) is None)
        if bad:
            raise ValueError(f"null interdit pour : {', '.join(bad)}")
        return self


# ================================================================ Tâches
class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str | None = None
    due_date: date | None = None


class TaskUpdate(PatchModel):
    NOT_NULL = frozenset({"title", "done"})

    title: str | None = Field(default=None, min_length=1, max_length=200)
    notes: str | None = None
    done: bool | None = None
    due_date: date | None = None


class TaskOut(TaskIn):
    model_config = ORM

    id: int
    done: bool
    created_at: datetime


# ================================================================ Garmin / Sport
class GarminDailyOut(BaseModel):
    model_config = ORM

    day: date
    steps: int | None
    resting_hr: int | None
    sleep_hours: float | None
    body_battery_max: int | None
    body_battery_current: int | None = None
    stress_avg: int | None


class ActivityOut(BaseModel):
    model_config = ORM

    id: int
    start_time: datetime
    type_key: str
    name: str | None
    duration_min: float | None
    distance_km: float | None
    elevation_gain_m: float | None
    avg_hr: int | None


class WeekStat(BaseModel):
    week_start: date
    gym_sessions: int
    minutes: float
    elevation_m: float
    hike_km: float


class Readiness(BaseModel):
    level: Literal["green", "orange", "red", "unknown"]
    label: str
    reasons: list[str]


class SyncRequestOut(BaseModel):
    id: int
    state: Literal["pending", "running", "done", "error", "expired"]
    requested_at: datetime
    finished_at: datetime | None
    message: str | None


class SyncStatus(BaseModel):
    request: SyncRequestOut | None
    last_sync_at: datetime | None = Field(description="Dernière synchro serveur ↔ Garmin ayant reçu des données")
    device_sync_at: datetime | None = Field(description="Dernier envoi de la montre vers Garmin Connect")


class SportSummary(BaseModel):
    goal: int
    gym_this_week: int
    streak_weeks: int
    readiness: Readiness
    gym_today: bool = False
    today: GarminDailyOut | None
    weeks: list[WeekStat]
    recent: list[ActivityOut]


# ================================================================ Projets dev
ProjectStatus = Literal["idea", "active", "paused", "done"]
REPO_PATTERN = r"^[\w.-]+/[\w.-]+$"


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    repo: str | None = Field(default=None, pattern=REPO_PATTERN)
    status: ProjectStatus = "idea"
    next_step: str | None = None


class ProjectUpdate(PatchModel):
    NOT_NULL = frozenset({"name", "status"})

    name: str | None = Field(default=None, min_length=1, max_length=100)
    repo: str | None = Field(default=None, pattern=REPO_PATTERN)
    status: ProjectStatus | None = None
    next_step: str | None = None


class ProjectOut(ProjectIn):
    model_config = ORM

    id: int
    open_issues: int | None
    last_push_at: datetime | None


# ================================================================ Business / Leads
LeadStatus = Literal["new", "contacted", "follow_up", "meeting", "proposal", "won", "lost"]
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
NAF_PATTERN = r"^\d{2}\.\d{2}[A-Z]$"


class LeadFields(BaseModel):
    company: str = Field(min_length=1, max_length=200)
    siren: str | None = Field(default=None, pattern=r"^\d{9}$")
    segment: str | None = Field(default=None, max_length=60)
    naf: str | None = Field(default=None, pattern=NAF_PATTERN)
    contact_name: str | None = Field(default=None, max_length=150)
    email: str | None = Field(default=None, max_length=200, pattern=EMAIL_PATTERN)
    phone: str | None = Field(default=None, max_length=40)
    website: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=300)
    postal_code: str | None = Field(default=None, max_length=10)
    city: str | None = Field(default=None, max_length=120)
    next_action: str | None = None
    next_action_date: date | None = None
    notes: str | None = None


class LeadIn(LeadFields):
    status: LeadStatus = "new"
    source: str = Field(default="manual", max_length=30)


class LeadIngest(LeadFields):
    """Format accepté par POST /leads/ingest (formulaire, script, n8n...)."""

    source: str = Field(default="api", max_length=30)


class LeadUpdate(PatchModel):
    NOT_NULL = frozenset({"company", "status"})

    company: str | None = Field(default=None, min_length=1, max_length=200)
    segment: str | None = Field(default=None, max_length=60)
    contact_name: str | None = Field(default=None, max_length=150)
    email: str | None = Field(default=None, max_length=200, pattern=EMAIL_PATTERN)
    phone: str | None = Field(default=None, max_length=40)
    website: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=300)
    postal_code: str | None = Field(default=None, max_length=10)
    city: str | None = Field(default=None, max_length=120)
    status: LeadStatus | None = None
    next_action: str | None = None
    next_action_date: date | None = None
    notes: str | None = None


class LeadActivityIn(BaseModel):
    kind: Literal["note", "call", "email", "meeting"] = "note"
    content: str = Field(min_length=1)


class LeadActivityOut(BaseModel):
    model_config = ORM

    id: int
    kind: str
    content: str
    created_at: datetime


class LeadOut(LeadFields):
    model_config = ORM

    id: int
    status: str
    source: str
    created_at: datetime
    updated_at: datetime


class LeadDetail(LeadOut):
    activities: list[LeadActivityOut]


class LeadStats(BaseModel):
    total: int
    due: int
    by_status: dict[str, int]
    by_segment: dict[str, int]


class SegmentItem(BaseModel):
    naf: str
    label: str


class SegmentGroup(BaseModel):
    group: str
    items: list[SegmentItem]


class IngestResult(BaseModel):
    created: int
    skipped: int
    ids: list[int]


class CompanyResult(BaseModel):
    siren: str
    name: str
    address: str | None
    postal_code: str | None
    city: str | None
    naf: str | None
    created: str | None
    headcount: str | None
    directors: list[str]
    in_pipeline: bool = False


class CompanySearchOut(BaseModel):
    results: list[CompanyResult]
    total: int
    page: int
    total_pages: int


# ================================================================ Finances
AccountKind = Literal["livret", "assurance_vie", "pee", "pea", "compte_courant", "scpi", "autre"]


class AccountIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    kind: AccountKind = "livret"
    annual_rate: float = Field(default=0.0, ge=-20, le=50)
    active: bool = True
    # null = apport non renseigné / pas de plafond
    monthly_contribution: OptionalAmount = Field(default=None, ge=-100_000, le=100_000)
    ceiling: OptionalAmount = Field(default=None, gt=0)


class AccountUpdate(PatchModel):
    NOT_NULL = frozenset({"name", "kind", "annual_rate", "active"})

    name: str | None = Field(default=None, min_length=1, max_length=100)
    kind: AccountKind | None = None
    annual_rate: float | None = Field(default=None, ge=-20, le=50)
    active: bool | None = None
    monthly_contribution: OptionalAmount = Field(default=None, ge=-100_000, le=100_000)
    ceiling: OptionalAmount = Field(default=None, gt=0)


class AccountOut(AccountIn):
    model_config = ORM

    id: int


class SnapshotItem(BaseModel):
    account_id: int
    balance: Amount


class SnapshotBatch(BaseModel):
    month: date
    balances: list[SnapshotItem] = Field(min_length=1)

    @field_validator("month")
    @classmethod
    def first_of_month(cls, v: date) -> date:
        return v.replace(day=1)


class SnapshotOut(BaseModel):
    model_config = ORM

    account_id: int
    month: date
    balance: float


class GoalIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    target_amount: Amount = Field(gt=0)
    target_date: date | None = None


class GoalOut(GoalIn):
    model_config = ORM

    id: int


class MonthPoint(BaseModel):
    month: date
    total: float
    projected: bool


class GoalProgress(GoalOut):
    progress: float
    eta: date | None
    on_track: bool


class AccountBalance(BaseModel):
    account_id: int
    name: str
    kind: str
    active: bool
    annual_rate: float
    balance: float
    planned_contribution: float | None   # saisi sur le compte
    measured_contribution: float | None  # mesuré sur l'historique, intérêts retirés
    contribution: float                  # utilisé dans la projection
    ceiling: float | None
    full_month: date | None              # mois où le plafond bloque l'apport
    unplaced: float                      # apport mensuel qui ne rentre plus, une fois plein
    interest_12m: float
    interest_to_horizon: float
    projected_balance: float             # à l'horizon


class FinanceSettingsIn(BaseModel):
    # null = pas d'épargne prévue (la projection utilise alors l'épargne mesurée)
    planned_monthly_saving: OptionalAmount = Field(default=None, ge=-100_000, le=100_000)


class FinanceSettingsOut(FinanceSettingsIn):
    pass


SavingSource = Literal["accounts", "measured", "planned", "simulated", "none"]


class FinanceSummary(BaseModel):
    latest_total: float
    latest_month: date | None
    monthly_saving: float
    saving_source: SavingSource
    measured_saving: float | None
    planned_monthly_saving: float | None
    history_months: int
    min_history_months: int
    weighted_rate: float
    interest_12m: float
    interest_to_horizon: float
    horizon: date
    months: list[MonthPoint]
    by_account: list[AccountBalance]
    goals: list[GoalProgress]
