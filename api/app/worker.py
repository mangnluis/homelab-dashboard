"""Worker de synchro : Garmin Connect + GitHub, toutes les heures.

Lancement : python -m app.worker
"""

import logging
import os
from datetime import date, datetime, timedelta

import httpx
from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy import func, select

from . import models  # noqa: F401
from .db import Base, SessionLocal, engine
from .models import GarminActivity, GarminDaily, Project

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("worker")

# Premier lancement : historique plus long (série de semaines, moyenne FC repos)
DAILY_DAYS, DAILY_BACKFILL = 7, 30
ACTIVITY_DAYS, ACTIVITY_BACKFILL = 14, 365


# ---------- Garmin ----------
TOKENSTORE = os.getenv("GARMIN_TOKENSTORE", "/data/garmin")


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


def _day_summary(client, day: date) -> GarminDaily:
    iso = day.isoformat()
    stats = client.get_stats(iso) or {}
    sleep_seconds = None
    try:
        sleep = client.get_sleep_data(iso) or {}
        sleep_seconds = (sleep.get("dailySleepDTO") or {}).get("sleepTimeSeconds")
    except Exception as exc:  # le sommeil peut manquer
        log.debug("Sommeil indisponible pour %s : %s", iso, exc)

    return GarminDaily(
        day=day,
        steps=stats.get("totalSteps"),
        resting_hr=stats.get("restingHeartRate"),
        sleep_hours=round(sleep_seconds / 3600, 2) if sleep_seconds else None,
        body_battery_max=stats.get("bodyBatteryHighestValue"),
        stress_avg=stats.get("averageStressLevel"),
    )


def _to_activity(a: dict) -> GarminActivity:
    def num(key, factor=1.0, digits=1):
        value = a.get(key)
        return round(value * factor, digits) if value else None

    return GarminActivity(
        id=a["activityId"],
        start_time=datetime.fromisoformat(a["startTimeLocal"]),
        type_key=(a.get("activityType") or {}).get("typeKey", "unknown"),
        name=a.get("activityName"),
        duration_min=num("duration", 1 / 60),
        distance_km=num("distance", 1 / 1000, 2),
        elevation_gain_m=num("elevationGain", 1, 0),
        avg_hr=int(a["averageHR"]) if a.get("averageHR") else None,
        calories=int(a["calories"]) if a.get("calories") else None,
    )


def sync_garmin():
    if not garmin_configured():
        log.info("Garmin non connecté : lance garmin-login.cmd (ou python -m app.garmin_login)")
        return
    try:
        client = _garmin_client()
        today = date.today()
        with SessionLocal() as db:
            has_daily = db.scalar(select(func.count()).select_from(GarminDaily))
            n_days = DAILY_DAYS if has_daily else DAILY_BACKFILL
            for i in range(n_days):
                db.merge(_day_summary(client, today - timedelta(days=i)))

            has_acts = db.scalar(select(func.count()).select_from(GarminActivity))
            span = ACTIVITY_DAYS if has_acts else ACTIVITY_BACKFILL
            start = (today - timedelta(days=span)).isoformat()
            raw = client.get_activities_by_date(start, today.isoformat()) or []
            for a in raw:
                db.merge(_to_activity(a))
            db.commit()
        _save_tokens(client)
        log.info("Garmin : %s jours et %s activités synchronisés", n_days, len(raw))
    except Exception:
        log.exception("Échec de la synchro Garmin")


# ---------- GitHub ----------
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


def main():
    Base.metadata.create_all(engine)
    scheduler = BlockingScheduler(timezone="Europe/Paris")
    now = datetime.now()
    scheduler.add_job(sync_garmin, "interval", hours=1, next_run_time=now)
    scheduler.add_job(sync_github, "interval", hours=1, next_run_time=now)
    log.info("Worker démarré")
    scheduler.start()


if __name__ == "__main__":
    main()
