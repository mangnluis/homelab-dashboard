"""Schémas de l'onglet Entraînement : validation de chaque objet reçu en synchro."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Score = Field(default=None, ge=1, le=5)


class _In(BaseModel):
    # Le client peut envoyer des champs d'affichage en plus : on les ignore
    model_config = ConfigDict(extra="ignore")


# ------------------------------------------------------------------ programme
class PlanItem(_In):
    """Exercice prescrit dans une séance de programme. Les reps sont une
    fourchette de deux entiers : jamais une chaîne, jamais une date."""

    id: str = Field(min_length=1, max_length=64)
    exercise_id: str = Field(min_length=1, max_length=64)
    superset: str | None = Field(default=None, max_length=16)  # même valeur = enchaînés
    note: str | None = Field(default=None, max_length=500)
    # Muscu
    sets: int | None = Field(default=3, ge=1, le=20)
    reps_min: int | None = Field(default=8, ge=1, le=100)
    reps_max: int | None = Field(default=12, ge=1, le=100)
    rpe: float | None = Field(default=None, ge=1, le=10)
    rest_s: int | None = Field(default=120, ge=0, le=900)
    # Cardio
    duration_min: float | None = Field(default=None, ge=0, le=600)
    distance_km: float | None = Field(default=None, ge=0, le=300)
    intensity: str | None = Field(default=None, max_length=40)  # « Z2 », « modérée »…
    mode: Literal["continu", "fractionné"] | None = None
    intervals: str | None = Field(default=None, max_length=80)  # « 8 × 30 s / 90 s »

    @model_validator(mode="after")
    def _range_order(self):
        if self.reps_min and self.reps_max and self.reps_min > self.reps_max:
            self.reps_min, self.reps_max = self.reps_max, self.reps_min
        return self


class PlanSession(_In):
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=80)
    weekday: int | None = Field(default=None, ge=1, le=7)  # 1 = lundi
    items: list[PlanItem] = []


# ------------------------------------------------------------------ objets synchronisés
class ExerciseData(_In):
    name: str = Field(min_length=1, max_length=120)
    muscles: list[str] = []
    equipment: str | None = Field(default=None, max_length=40)
    kind: Literal["muscu", "cardio"] = "muscu"
    custom: bool = True
    favorite: bool = False
    notes: str | None = Field(default=None, max_length=1000)


class ProgramData(_In):
    name: str = Field(min_length=1, max_length=120)
    weeks: int | None = Field(default=None, ge=1, le=104)
    days_per_week: int | None = Field(default=None, ge=1, le=7)
    status: Literal["draft", "active", "archived"] = "draft"
    sessions: list[PlanSession] = []
    notes: str | None = Field(default=None, max_length=2000)
    start_date: date | None = None
    activated_at: int | None = None
    archived_at: int | None = None


class WorkoutData(_In):
    day: date
    day_estimated: bool = False
    program_id: str | None = Field(default=None, max_length=64)
    session_key: str | None = Field(default=None, max_length=64)
    title: str | None = Field(default=None, max_length=120)
    plan: list[PlanItem] = []
    notes: str | None = Field(default=None, max_length=2000)
    week: int | None = Field(default=None, ge=1, le=200)
    started_at: int | None = None
    finished_at: int | None = None
    source: str = Field(default="app", max_length=20)


class SetData(_In):
    workout_id: str = Field(min_length=1, max_length=64)
    exercise_id: str = Field(min_length=1, max_length=64)
    position: int = Field(default=0, ge=0, le=200)
    set_index: int = Field(default=0, ge=0, le=100)
    load_kg: float | None = Field(default=None, ge=0, le=1000)
    reps: int | None = Field(default=None, ge=0, le=500)
    rpe: float | None = Field(default=None, ge=1, le=10)
    comment: str | None = Field(default=None, max_length=500)
    duration_min: float | None = Field(default=None, ge=0, le=600)
    distance_km: float | None = Field(default=None, ge=0, le=300)
    source: str = Field(default="app", max_length=20)


class DailyData(_In):
    day: date
    day_estimated: bool = False
    weight: float | None = Field(default=None, gt=20, lt=300)
    session_done: bool | None = None
    free_meal: bool | None = None
    sleep: int | None = Score
    stress: int | None = Score
    motivation: int | None = Score
    energy: int | None = Score
    hunger: int | None = Score
    cardio_min: int | None = Field(default=None, ge=0, le=1440)
    steps: int | None = Field(default=None, ge=0, le=200_000)
    note: str | None = Field(default=None, max_length=1000)
    source: str = Field(default="app", max_length=20)


DATA_SCHEMAS: dict[str, type[_In]] = {
    "exercise": ExerciseData,
    "program": ProgramData,
    "workout": WorkoutData,
    "set": SetData,
    "daily": DailyData,
}

EntityType = Literal["exercise", "program", "workout", "set", "daily"]


class Change(BaseModel):
    type: EntityType
    id: str = Field(min_length=1, max_length=64)
    updated_at: int = Field(ge=0)  # ms, horloge du client
    deleted: bool = False
    data: dict = {}


class SyncIn(BaseModel):
    since: int = 0  # dernier `seq` vu par le client (0 = tout)
    changes: list[Change] = Field(default=[], max_length=2000)


class ChangeResult(BaseModel):
    type: str
    id: str
    status: Literal["applied", "stale", "rejected"]
    reason: str | None = None


class SyncOut(BaseModel):
    results: list[ChangeResult]
    cursor: int
    full: bool  # True : `entities` contient tout l'état (since = 0)
    entities: dict[str, list[dict]]
