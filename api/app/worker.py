"""Worker de synchro : Garmin Connect + GitHub, toutes les heures.

Lancement : python -m app.worker
"""

import logging
import os
import time
from datetime import date, datetime, timedelta

import httpx
from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy import func, select

from . import models  # noqa: F401
from .db import SessionLocal, sync_schema
from .models import GarminActivity, GarminDaily, GarminRaw, Project
from .services import garmin_parse as gp

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("worker")

# Synchro courante : quelques jours (sommeil/VFC se finalisent le matin).
# Premier lancement : historique plus long pour les moyennes et tendances.
DAILY_DAYS, DAILY_BACKFILL = 3, 30
ACTIVITY_DAYS, ACTIVITY_BACKFILL = 14, 365
VO2_BACKFILL, HRV_BACKFILL = 180, 90
PAUSE_S = 0.3  # entre deux jours, pour ménager l'API Garmin

TOKENSTORE = os.getenv("GARMIN_TOKENSTORE", "/data/garmin")


# ------------------------------------------------------------------ connexion
def garmin_configured() -> bool:
    """Jetons créés par `python -m app.garmin_login`, ou identifiants dans .env."""
    has_tokens = os.path.isdir(TOKENSTORE) and any(os.scandir(TOKENSTORE))
    has_creds = bool(os.getenv("GARMIN_EMAIL") and os.getenv("GARMIN_PASSWORD"))
    return has_tokens or has_creds


def _garmin_client():
    from garminconnect import Garmin

    # garminconnect >= 0.3 : charge les jetons du tokenstore (et les rafraîchit) ;
    # sinon se connecte avec les identifiants et enregistre de nouveaux jetons.
    client = Garmin(os.getenv("GARMIN_EMAIL") or None, os.getenv("GARMIN_PASSWORD") or None)
    client.login(TOKENSTORE)
    return client


def _save_tokens(client):
    """Persiste les jetons éventuellement rafraîchis pendant la synchro."""
    try:
        client.client.dump(TOKENSTORE)
    except Exception as exc:
        log.debug("Jetons Garmin non réenregistrés : %s", exc)


def _safe(label: str, fn, *args, **kwargs):
    """Un endpoint en échec (non dispo sur la montre, 404...) ne bloque pas le reste."""
    try:
        return fn(*args, **kwargs)
    except Exception as exc:
        log.warning("Garmin %s : %s", label, exc)
        return None


# ------------------------------------------------------------------ écriture
def _upsert_daily(db, day: date, values: dict):
    """N'écrase jamais une valeur existante par None (endpoint en échec)."""
    row = db.get(GarminDaily, day) or GarminDaily(day=day)
    for key, value in values.items():
        if value is not None and hasattr(GarminDaily, key):
            setattr(row, key, value)
    db.merge(row)
    db.flush()  # sinon un 2e upsert du même jour (autoflush off) créerait un doublon


def _store_raw(db, day: date, kind: str, payload):
    if payload is not None:
        db.merge(GarminRaw(day=day, kind=kind, payload=payload))


def _sync_day(client, db, day: date):
    iso = day.isoformat()
    stats = _safe("stats", client.get_stats, iso)
    sleep = _safe("sommeil", client.get_sleep_data, iso)
    hrv = _safe("VFC", client.get_hrv_data, iso)
    readiness = _safe("readiness", client.get_training_readiness, iso)
    status = _safe("statut", client.get_training_status, iso)

    values = {}
    values.update(gp.parse_stats(stats))
    values.update(gp.parse_sleep(sleep))  # prioritaire sur les valeurs de stats
    values.update(gp.parse_hrv(hrv))
    values.update(gp.parse_readiness(readiness))
    values.update(gp.parse_training_status(status))
    _upsert_daily(db, day, values)

    # Bruts gardés pour le debug (sans les gros tableaux de mesures)
    if isinstance(hrv, dict):
        hrv = {k: v for k, v in hrv.items() if k != "hrvReadings"}
    if isinstance(sleep, dict):
        sleep = {k: sleep.get(k) for k in ("dailySleepDTO",)}
    for kind, payload in [("stats", stats), ("sleep", sleep), ("hrv", hrv),
                          ("readiness", readiness), ("training_status", status)]:
        _store_raw(db, day, kind, payload)


def _sync_ranges(client, db, today: date, backfill: bool):
    """Séries longues (VO2 max, VFC) en un appel chacune."""
    vo2_days = VO2_BACKFILL if backfill else 14
    data = _safe("VO2 max (période)", client.get_max_metrics_range,
                 (today - timedelta(days=vo2_days)).isoformat(), today.isoformat())
    for day, value in gp.vo2max_series(data):
        _upsert_daily(db, date.fromisoformat(day), {"vo2max": value})

    if backfill:
        data = _safe("VFC (période)", client.get_hrv_data_range,
                     (today - timedelta(days=HRV_BACKFILL)).isoformat(), today.isoformat())
        for item in gp.hrv_series(data):
            day = date.fromisoformat(item.pop("day"))
            _upsert_daily(db, day, item)


def _sync_snapshots(client, db, today: date):
    """Données ponctuelles, une fois par jour : prédictions, scores, records."""
    already = db.scalar(select(func.count()).select_from(GarminRaw).where(
        GarminRaw.day == today, GarminRaw.kind == "race_predictions"))
    if already:
        return
    start12w = (today - timedelta(weeks=12)).isoformat()
    _store_raw(db, today, "race_predictions", _safe("prédictions", client.get_race_predictions))
    _store_raw(db, today, "endurance_score", _safe("endurance score", client.get_endurance_score, start12w, today.isoformat()))
    _store_raw(db, today, "hill_score", _safe("hill score", client.get_hill_score, start12w, today.isoformat()))
    _store_raw(db, today, "fitness_age", _safe("âge physique", client.get_fitnessage_data, today.isoformat()))
    _store_raw(db, today, "personal_records", _safe("records", client.get_personal_record))
    _store_raw(db, today, "personal_record_types", _safe("types de records", client.get_personal_record_types))


def sync_garmin():
    if not garmin_configured():
        log.info("Garmin non connecté : lance garmin-login.cmd (ou python -m app.garmin_login)")
        return
    try:
        client = _garmin_client()
        today = date.today()
        with SessionLocal() as db:
            backfill = not db.scalar(select(func.count()).select_from(GarminDaily).where(
                GarminDaily.sleep_score.is_not(None)))
            n_days = DAILY_BACKFILL if backfill else DAILY_DAYS
            for i in range(n_days):
                _sync_day(client, db, today - timedelta(days=i))
                db.commit()
                time.sleep(PAUSE_S)
            _sync_ranges(client, db, today, backfill)

            has_acts = db.scalar(select(func.count()).select_from(GarminActivity))
            span = ACTIVITY_DAYS if has_acts and not backfill else ACTIVITY_BACKFILL
            raw = _safe("activités", client.get_activities_by_date,
                        (today - timedelta(days=span)).isoformat(), today.isoformat()) or []
            for a in raw:
                db.merge(GarminActivity(**gp.parse_activity(a)))

            _sync_snapshots(client, db, today)
            db.commit()
        _save_tokens(client)
        log.info("Garmin : %s jours et %s activités synchronisés%s",
                 n_days, len(raw), " (historique initial)" if backfill else "")
    except Exception:
        log.exception("Échec de la synchro Garmin")


# ------------------------------------------------------------------ GitHub
def sync_github():
    headers = {"Accept": "application/vnd.github+json"}
    if token := os.getenv("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"

    with SessionLocal() as db, httpx.Client(headers=headers, timeout=10) as http:
        projects = db.scalars(select(Project).where(Project.repo.is_not(None))).all()
        for project in projects:
            try:
                resp = http.get(f"https://api.github.com/repos/{project.repo}")
                resp.raise_for_status()
                data = resp.json()
                project.open_issues = data.get("open_issues_count")
                if pushed := data.get("pushed_at"):
                    project.last_push_at = datetime.fromisoformat(pushed.replace("Z", "+00:00"))
            except httpx.HTTPError as exc:
                log.warning("GitHub %s : %s", project.repo, exc)
        db.commit()
    log.info("GitHub : %s projets synchronisés", len(projects))


HEARTBEAT = "/tmp/heartbeat"


def heartbeat():
    """Preuve de vie pour le healthcheck Docker (le planificateur tourne)."""
    with open(HEARTBEAT, "w") as f:
        f.write(datetime.now().isoformat())


def main():
    sync_schema()
    heartbeat()
    scheduler = BlockingScheduler(
        timezone="Europe/Paris",
        # Après une veille ou un redémarrage, on rattrape une seule fois au lieu d'empiler
        job_defaults={"coalesce": True, "max_instances": 1, "misfire_grace_time": 900},
    )
    now = datetime.now()
    scheduler.add_job(heartbeat, "interval", minutes=1)
    scheduler.add_job(sync_garmin, "interval", hours=1, next_run_time=now)
    scheduler.add_job(sync_github, "interval", hours=1, next_run_time=now)
    log.info("Worker démarré")
    scheduler.start()


if __name__ == "__main__":
    main()
