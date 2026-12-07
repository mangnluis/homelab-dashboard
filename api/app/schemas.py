from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ORM = ConfigDict(from_attributes=True)


# ================================================================ Tâches
class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str | None = None
    due_date: date | None = None


class TaskUpdate(BaseModel):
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


class SportSummary(BaseModel):
    goal: int
    gym_this_week: int
    streak_weeks: int
    readiness: Readiness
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


class ProjectUpdate(BaseModel):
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


class LeadUpdate(BaseModel):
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


class AccountUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    kind: AccountKind | None = None
    annual_rate: float | None = Field(default=None, ge=-20, le=50)
    active: bool | None = None


class AccountOut(AccountIn):
    model_config = ORM

    id: int


class SnapshotItem(BaseModel):
    account_id: int
    balance: float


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
    target_amount: float = Field(gt=0)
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
    balance: float


class FinanceSummary(BaseModel):
    latest_total: float
    latest_month: date | None
    monthly_saving: float
    weighted_rate: float
    horizon: date
    months: list[MonthPoint]
    by_account: list[AccountBalance]
    goals: list[GoalProgress]
