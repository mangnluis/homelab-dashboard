"""Réglages lus depuis l'environnement (.env)."""

import os
from datetime import date, timedelta


def _set(name: str, default: str) -> set[str]:
    return {v.strip() for v in os.getenv(name, default).split(",") if v.strip()}


# --- Sport
GYM_WEEKLY_GOAL = int(os.getenv("GYM_WEEKLY_GOAL", "5"))
GYM_ACTIVITY_TYPES = _set(
    "GYM_ACTIVITY_TYPES", "strength_training,fitness_equipment,hiit,indoor_cardio"
)
HIKE_ACTIVITY_TYPES = _set(
    "HIKE_ACTIVITY_TYPES", "hiking,walking,trail_running,mountaineering"
)

# --- Santé
SLEEP_GOAL_H = float(os.getenv("SLEEP_GOAL_H", "8"))
# Bouton « Synchroniser » : une demande non prise en charge par le worker dans ce
# délai (worker arrêté) expire au lieu d'être exécutée des heures plus tard
SYNC_REQUEST_TTL = timedelta(minutes=10)

# --- Finances : horizon de projection (fin de l'alternance par défaut)
FINANCE_HORIZON = date.fromisoformat(os.getenv("FINANCE_HORIZON", "2028-10") + "-01")


def leads_api_key() -> str | None:
    """Lu à chaque appel pour pouvoir changer la clé sans rebuild."""
    return os.getenv("LEADS_API_KEY") or None
