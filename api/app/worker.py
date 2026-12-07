"""Worker de synchro : Garmin Connect + GitHub, toutes les heures.

Lancement : python -m app.worker
"""

import logging
import os
from datetime import date, datetime, timedelta

import httpx
from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy import select

from . import models  # noqa: F401
from .db import Base, SessionLocal, engine
from .models import GarminDaily, Project

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("worker")

GARMIN_DAYS_BACK = 7


# ---------- Garmin ----------
def _garmin_client():
    from garminconnect import Garmin

    email, password = os.getenv("GARMIN_EMAIL"), os.getenv("GARMIN_PASSWORD")
    tokenstore = os.getenv("GARMIN_TOKENSTORE", "/data/garmin")
    client = Garmin(email, password)
    try:
        client.login(tokenstore)  # réutilise les tokens sauvegardés
    except Exception:
        client.login()
        client.garth.dump(tokenstore)
    return client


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


def sync_garmin():
    if not (os.getenv("GARMIN_EMAIL") and os.getenv("GARMIN_PASSWORD")):
        log.info("Garmin non configuré (GARMIN_EMAIL/PASSWORD), synchro ignorée")
        return
    try:
        client = _garmin_client()
        with SessionLocal() as db:
            for i in range(GARMIN_DAYS_BACK):
                db.merge(_day_summary(client, date.today() - timedelta(days=i)))
            db.commit()
        log.info("Garmin : %s jours synchronisés", GARMIN_DAYS_BACK)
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
