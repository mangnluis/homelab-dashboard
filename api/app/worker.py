"""Worker de synchro : Garmin Connect + GitHub, toutes les heures.

Lancement : python -m app.worker
"""

import logging
import os
import threading
import time
from datetime import date, datetime, timedelta, timezone

import httpx
from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy import func, select

from . import models, models_training  # noqa: F401
from .db import SessionLocal, sync_schema
from . import config
from .models import GARMIN_SYNC_KIND, GarminActivity, GarminDaily, GarminRaw, Project, SyncRequest
from .services import garmin_parse as gp

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("worker")
# Le job « demandes de synchro » tourne toutes les 10 s : on coupe le bavardage d'APScheduler
logging.getLogger("apscheduler").setLevel(logging.WARNING)

# Synchro courante : quelques jours (sommeil/VFC se finalisent le matin).
# Premier lancement : historique plus long pour les moyennes et tendances.
DAILY_DAYS, DAILY_BACKFILL = 3, 30
ACTIVITY_DAYS, ACTIVITY_BACKFILL = 14, 365
VO2_BACKFILL, HRV_BACKFILL = 180, 90
PAUSE_S = 0.3  # entre deux jours, pour ménager l'API Garmin
# Training Readiness : rattrapage progressif jusqu'à 1 an (calendrier annuel), par
# blocs de 28 jours via get_training_readiness_range, 3 blocs par cycle horaire
# (≈ 84 jours/heure : l'année est complète en 5 cycles, sans rafale vers Garmin)
READINESS_HISTORY_DAYS, READINESS_CHUNK_DAYS, READINESS_CHUNKS_PER_RUN = 365, 28, 3
READINESS_BACKFILL_KIND = "readiness_history"
READINESS_RECENT_DAYS = 7  # relus à chaque cycle : l'appel par jour en manque parfois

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
        # fetched_at explicite : le server_default ne joue qu'à l'insertion, pas au merge
        db.merge(GarminRaw(day=day, kind=kind, payload=payload,
                           fetched_at=datetime.now(timezone.utc)))


def _sync_day(client, db, day: date) -> bool:
    """Renvoie True si Garmin a répondu à au moins un endpoint pour ce jour."""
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
    payloads = [("stats", stats), ("sleep", sleep), ("hrv", hrv),
                ("readiness", readiness), ("training_status", status)]
    for kind, payload in payloads:
        _store_raw(db, day, kind, payload)
    return any(payload is not None for _, payload in payloads)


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


def _readiness_chunk(client, start: date, end: date) -> dict[date, list] | None:
    """Entrées Training Readiness groupées par jour ; None si Garmin a échoué."""
    if hasattr(client, "get_training_readiness_range"):
        data = _safe("readiness (période)", client.get_training_readiness_range,
                     start.isoformat(), end.isoformat())
        if data is None:
            return None
        by_day: dict[date, list] = {}
        for entry in data if isinstance(data, list) else [data]:
            if isinstance(entry, dict) and entry.get("calendarDate"):
                by_day.setdefault(date.fromisoformat(entry["calendarDate"][:10]), []).append(entry)
        return by_day
    # Ancienne version de garminconnect : un appel par jour
    by_day = {}
    d = start
    while d <= end:
        by_day[d] = _safe("readiness", client.get_training_readiness, d.isoformat()) or []
        d += timedelta(days=1)
        time.sleep(PAUSE_S)
    return by_day


def _store_readiness(db, by_day: dict[date, list]):
    for day, entries in by_day.items():
        values = gp.parse_readiness(entries)
        if values:
            _upsert_daily(db, day, values)


def _backfill_readiness(client, db, today: date):
    """Training Readiness par période : les 7 derniers jours à chaque cycle, puis
    l'historique jusqu'à 1 an, quelques blocs par cycle. L'avancement est gardé
    dans garmin_raw (kind READINESS_BACKFILL_KIND)."""
    recent = _readiness_chunk(client, today - timedelta(days=READINESS_RECENT_DAYS - 1), today)
    if recent:
        _store_readiness(db, recent)

    state = db.scalar(select(GarminRaw).where(GarminRaw.kind == READINESS_BACKFILL_KIND)
                      .order_by(GarminRaw.day.desc()).limit(1))
    payload = state.payload if state and isinstance(state.payload, dict) else {}
    limit = today - timedelta(days=READINESS_HISTORY_DAYS - 1)
    oldest = date.fromisoformat(payload["oldest"]) if payload.get("oldest") else today + timedelta(days=1)
    if oldest <= limit:
        return
    for _ in range(READINESS_CHUNKS_PER_RUN):
        end = oldest - timedelta(days=1)
        start = max(end - timedelta(days=READINESS_CHUNK_DAYS - 1), limit)
        by_day = _readiness_chunk(client, start, end)
        if by_day is None:
            break  # Garmin indisponible : on reprendra au prochain cycle
        _store_readiness(db, by_day)
        oldest = start
        log.info("Garmin : Training Readiness rattrapée jusqu'au %s (%s jours)", start, len(by_day))
        if oldest <= limit:
            break
        time.sleep(PAUSE_S)
    if state is not None and state.day != today:
        db.delete(state)
        db.flush()
    _store_raw(db, today, READINESS_BACKFILL_KIND, {"oldest": oldest.isoformat(), "done": oldest <= limit})
    db.commit()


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


# Synchro horaire et synchro du bouton ne doivent jamais tourner en même temps
_sync_lock = threading.Lock()


class GarminNotConfigured(Exception):
    pass


def _run_garmin_sync() -> str:
    """Une synchro complète. Renvoie un résumé lisible, lève une exception en cas d'échec."""
    if not garmin_configured():
        raise GarminNotConfigured("Garmin non connecté : lance deploy/garmin-login.sh sur le serveur")
    client = _garmin_client()
    today = date.today()
    with SessionLocal() as db:
        # Historique initial tant qu'aucune synchro n'a abouti (indépendant des
        # données présentes : sans montre la nuit, sleep_score reste vide).
        backfill = not db.scalar(select(func.count()).select_from(GarminRaw).where(
            GarminRaw.kind == GARMIN_SYNC_KIND))
        n_days = DAILY_BACKFILL if backfill else DAILY_DAYS
        got_data = False
        for i in range(n_days):
            got_data |= _sync_day(client, db, today - timedelta(days=i))
            db.commit()
            time.sleep(PAUSE_S)
        _sync_ranges(client, db, today, backfill)
        _backfill_readiness(client, db, today)

        has_acts = db.scalar(select(func.count()).select_from(GarminActivity))
        span = ACTIVITY_DAYS if has_acts and not backfill else ACTIVITY_BACKFILL
        raw = _safe("activités", client.get_activities_by_date,
                    (today - timedelta(days=span)).isoformat(), today.isoformat()) or []
        for a in raw:
            db.merge(GarminActivity(**gp.parse_activity(a)))

        _sync_snapshots(client, db, today)
        if got_data or raw:
            _store_raw(db, today, GARMIN_SYNC_KIND,
                       {"days": n_days, "activities": len(raw), "backfill": backfill})
            summary = (f"{n_days} jours et {len(raw)} activités synchronisés"
                       + (" (historique initial)" if backfill else ""))
        else:
            summary = "Garmin n'a renvoyé aucune donnée"
            log.warning("Garmin : aucune donnée reçue, synchro non marquée comme réussie")
        db.commit()
    _save_tokens(client)
    return summary


def _error_message(exc: Exception) -> str:
    name = type(exc).__name__
    if isinstance(exc, GarminNotConfigured):
        return str(exc)
    if "Authentication" in name:
        return "Connexion Garmin refusée : relance deploy/garmin-login.sh sur le serveur"
    if "TooManyRequests" in name:
        return "Garmin limite les requêtes : réessaie dans quelques minutes"
    return f"Échec de la synchro ({name}) : voir docker compose logs worker"


def sync_garmin():
    """Synchro horaire. Saute son tour si une synchro manuelle est déjà en cours."""
    if not _sync_lock.acquire(blocking=False):
        log.info("Garmin : synchro déjà en cours, tour horaire sauté")
        return
    try:
        log.info("Garmin : %s", _run_garmin_sync())
    except GarminNotConfigured as exc:
        log.info("%s", exc)
    except Exception:
        log.exception("Échec de la synchro Garmin")
    finally:
        _sync_lock.release()


def process_sync_requests():
    """Traite les demandes du bouton « Synchroniser » de l'app (vérifié toutes les 10 s).
    Plusieurs clics rapprochés donnent une seule synchro ; une demande restée en
    attente trop longtemps (worker arrêté) expire au lieu d'être exécutée en retard."""
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        pending = db.scalars(
            select(SyncRequest).where(SyncRequest.started_at.is_(None)).order_by(SyncRequest.id)
        ).all()
        if not pending:
            return
        fresh = [r for r in pending if now - r.requested_at < config.SYNC_REQUEST_TTL]
        for r in pending:
            r.started_at = now
            if r not in fresh:
                r.finished_at, r.ok, r.message = now, False, "Demande expirée"
        db.commit()
        if not fresh:
            return

        log.info("Garmin : synchro demandée depuis l'app")
        with _sync_lock:  # attend la fin d'une éventuelle synchro horaire
            try:
                ok, message = True, _run_garmin_sync()
                log.info("Garmin : %s", message)
            except Exception as exc:
                log.exception("Échec de la synchro Garmin demandée depuis l'app")
                ok, message = False, _error_message(exc)
        done = datetime.now(timezone.utc)
        for r in fresh:
            r.finished_at, r.ok, r.message = done, ok, message
        db.commit()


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
    scheduler.add_job(process_sync_requests, "interval", seconds=10)
    scheduler.add_job(sync_github, "interval", hours=1, next_run_time=now)
    log.info("Worker démarré")
    scheduler.start()


if __name__ == "__main__":
    main()
