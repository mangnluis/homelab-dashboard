from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ProjectStatus = Literal["idea", "active", "paused", "done"]


# --- Tâches ---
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
    model_config = ConfigDict(from_attributes=True)

    id: int
    done: bool
    created_at: datetime


# --- Garmin ---
class GarminDailyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    day: date
    steps: int | None
    resting_hr: int | None
    sleep_hours: float | None
    body_battery_max: int | None
    stress_avg: int | None


# --- Projets ---
class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    repo: str | None = Field(default=None, pattern=r"^[\w.-]+/[\w.-]+$")
    status: ProjectStatus = "idea"
    next_step: str | None = None


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    repo: str | None = Field(default=None, pattern=r"^[\w.-]+/[\w.-]+$")
    status: ProjectStatus | None = None
    next_step: str | None = None


class ProjectOut(ProjectIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    open_issues: int | None
    last_push_at: datetime | None
