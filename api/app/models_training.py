"""Entraînement : bibliothèque d'exercices, programmes, séances réalisées, séries
et suivi quotidien.

Tout ce que le téléphone peut écrire hors ligne a un identifiant texte créé côté
client (UUID) et deux champs de synchro :
- `updated_at` : horodatage client (ms) de la dernière modification. La dernière
  modification gagne (un seul utilisateur).
- `seq` : compteur serveur, augmenté à chaque écriture. Le client tire ce qui a
  changé depuis le dernier `seq` vu (indépendant de l'horloge du téléphone).
Les suppressions sont douces (`deleted`) pour se propager aux autres appareils.

L'historique des séries est rattaché à l'exercice (exercise_id), pas au
programme : la progression suit l'exercice d'un programme à l'autre. Une séance
réalisée garde une copie de sa prescription (`plan`) : modifier le programme
ensuite ne réécrit pas l'historique.
"""

from datetime import date

from sqlalchemy import JSON, BigInteger, Boolean, Date, Float, Integer, Sequence, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base

SYNC_SEQ = Sequence("tr_sync_seq", metadata=Base.metadata)


class SyncMixin:
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    updated_at: Mapped[int] = mapped_column(BigInteger, default=0)
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    seq: Mapped[int] = mapped_column(BigInteger, index=True, default=0)


class TrExercise(SyncMixin, Base):
    """Exercice de la bibliothèque commune. id = « lib:<slug> » pour les exercices
    pré-remplis, UUID pour ceux créés dans l'app."""

    __tablename__ = "tr_exercises"

    name: Mapped[str] = mapped_column(String(120))
    muscles: Mapped[list] = mapped_column(JSON, default=list)  # principal en premier
    equipment: Mapped[str | None] = mapped_column(String(40), default=None)
    kind: Mapped[str] = mapped_column(String(10), default="muscu")  # muscu | cardio
    custom: Mapped[bool] = mapped_column(Boolean, default=False)
    favorite: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str | None] = mapped_column(Text, default=None)  # « Prise VEVOR », « siège sur 3 »


class TrProgram(SyncMixin, Base):
    """Programme. Ses séances et exercices prescrits sont un document JSON
    (`sessions`), édité et synchronisé d'un bloc : voir schemas_training.Session."""

    __tablename__ = "tr_programs"

    name: Mapped[str] = mapped_column(String(120))
    weeks: Mapped[int | None] = mapped_column(Integer, default=None)
    days_per_week: Mapped[int | None] = mapped_column(Integer, default=None)
    status: Mapped[str] = mapped_column(String(10), default="draft")  # draft | active | archived
    sessions: Mapped[list] = mapped_column(JSON, default=list)
    notes: Mapped[str | None] = mapped_column(Text, default=None)
    start_date: Mapped[date | None] = mapped_column(Date, default=None)
    activated_at: Mapped[int | None] = mapped_column(BigInteger, default=None)
    archived_at: Mapped[int | None] = mapped_column(BigInteger, default=None)


class TrWorkout(SyncMixin, Base):
    """Séance réalisée (ou en cours)."""

    __tablename__ = "tr_workouts"

    day: Mapped[date] = mapped_column(Date, index=True)
    day_estimated: Mapped[bool] = mapped_column(Boolean, default=False)  # date reconstituée (import Excel)
    program_id: Mapped[str | None] = mapped_column(String(64), default=None, index=True)
    session_key: Mapped[str | None] = mapped_column(String(64), default=None)
    title: Mapped[str | None] = mapped_column(String(120), default=None)
    plan: Mapped[list] = mapped_column(JSON, default=list)  # copie de la prescription au moment de la séance
    notes: Mapped[str | None] = mapped_column(Text, default=None)
    week: Mapped[int | None] = mapped_column(Integer, default=None)  # semaine du programme (1, 2…)
    started_at: Mapped[int | None] = mapped_column(BigInteger, default=None)
    finished_at: Mapped[int | None] = mapped_column(BigInteger, default=None)
    source: Mapped[str] = mapped_column(String(20), default="app")  # app | excel


class TrSet(SyncMixin, Base):
    """Une série réalisée. Muscu : charge, reps, RPE. Cardio : durée, distance."""

    __tablename__ = "tr_sets"

    workout_id: Mapped[str] = mapped_column(String(64), index=True)
    exercise_id: Mapped[str] = mapped_column(String(64), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0)  # ordre de l'exercice dans la séance
    set_index: Mapped[int] = mapped_column(Integer, default=0)
    load_kg: Mapped[float | None] = mapped_column(Float, default=None)
    reps: Mapped[int | None] = mapped_column(Integer, default=None)
    rpe: Mapped[float | None] = mapped_column(Float, default=None)
    comment: Mapped[str | None] = mapped_column(Text, default=None)
    duration_min: Mapped[float | None] = mapped_column(Float, default=None)
    distance_km: Mapped[float | None] = mapped_column(Float, default=None)
    source: Mapped[str] = mapped_column(String(20), default="app")


class TrDaily(SyncMixin, Base):
    """Suivi quotidien. id = date ISO (« 2026-12-08 »)."""

    __tablename__ = "tr_daily"

    day: Mapped[date] = mapped_column(Date, unique=True)
    day_estimated: Mapped[bool] = mapped_column(Boolean, default=False)
    weight: Mapped[float | None] = mapped_column(Float, default=None)
    session_done: Mapped[bool | None] = mapped_column(Boolean, default=None)
    free_meal: Mapped[bool | None] = mapped_column(Boolean, default=None)
    sleep: Mapped[int | None] = mapped_column(Integer, default=None)  # notes 1 à 5
    stress: Mapped[int | None] = mapped_column(Integer, default=None)
    motivation: Mapped[int | None] = mapped_column(Integer, default=None)
    energy: Mapped[int | None] = mapped_column(Integer, default=None)
    hunger: Mapped[int | None] = mapped_column(Integer, default=None)
    cardio_min: Mapped[int | None] = mapped_column(Integer, default=None)
    steps: Mapped[int | None] = mapped_column(Integer, default=None)
    note: Mapped[str | None] = mapped_column(Text, default=None)
    source: Mapped[str] = mapped_column(String(20), default="app")


SYNC_MODELS = {
    "exercise": TrExercise,
    "program": TrProgram,
    "workout": TrWorkout,
    "set": TrSet,
    "daily": TrDaily,
}
