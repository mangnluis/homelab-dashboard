import secrets
from datetime import date

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import config
from ..db import get_db
from ..models import Lead, LeadActivity
from ..schemas import (
    CompanySearchOut,
    IngestResult,
    LeadActivityIn,
    LeadActivityOut,
    LeadDetail,
    LeadIn,
    LeadIngest,
    LeadOut,
    LeadStats,
    LeadStatus,
    LeadUpdate,
    SegmentGroup,
)
from ..services import naf
from ..services.companies import CompanySearchError, search_companies

router = APIRouter(prefix="/leads", tags=["leads"])

CLOSED = ("won", "lost")


def _get_or_404(db: Session, lead_id: int) -> Lead:
    lead = db.get(Lead, lead_id)
    if lead is None:
        raise HTTPException(status_code=404, detail="Lead introuvable")
    return lead


def _find_duplicate(db: Session, data: LeadIn | LeadIngest) -> Lead | None:
    if data.siren:
        found = db.scalar(select(Lead).where(Lead.siren == data.siren))
        if found:
            return found
    if data.email:
        found = db.scalar(select(Lead).where(func.lower(Lead.email) == data.email.lower()))
        if found:
            return found
    return db.scalar(
        select(Lead).where(
            func.lower(Lead.company) == data.company.lower(),
            Lead.postal_code == data.postal_code,
        )
    )


def _with_segment(data: dict) -> dict:
    """Déduit le type de lead du code NAF quand il n'est pas fourni."""
    if not data.get("segment") and data.get("naf"):
        data["segment"] = naf.segment_for(data["naf"])
    return data


def require_api_key(x_api_key: str | None = Header(default=None)):
    expected = config.leads_api_key()
    if not expected:
        raise HTTPException(503, "Ingestion désactivée : définis LEADS_API_KEY dans .env")
    if not x_api_key or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(401, "Clé API invalide")


# ------------------------------------------------------------------ lecture
@router.get("", response_model=list[LeadOut])
def list_leads(
    status: LeadStatus | None = None,
    segment: str | None = Query(default=None, max_length=60),
    q: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
):
    stmt = select(Lead)
    if status:
        stmt = stmt.where(Lead.status == status)
    if segment:
        stmt = stmt.where(Lead.segment == segment)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Lead.company).like(like), func.lower(Lead.city).like(like)))
    stmt = stmt.order_by(Lead.next_action_date.asc().nulls_last(), Lead.updated_at.desc())
    return db.scalars(stmt).all()


@router.get("/stats", response_model=LeadStats)
def stats(db: Session = Depends(get_db)):
    rows = db.execute(select(Lead.status, func.count()).group_by(Lead.status)).all()
    due = db.scalar(
        select(func.count()).select_from(Lead).where(
            Lead.next_action_date <= date.today(), Lead.status.not_in(CLOSED)
        )
    )
    by_status = {s: n for s, n in rows}
    seg_rows = db.execute(
        select(Lead.segment, func.count()).where(Lead.segment.is_not(None)).group_by(Lead.segment)
    ).all()
    return {
        "total": sum(by_status.values()),
        "due": due or 0,
        "by_status": by_status,
        "by_segment": {s: n for s, n in seg_rows},
    }


@router.get("/segments", response_model=list[SegmentGroup])
def segments():
    """Catalogue des types de leads, par secteur, avec leur code NAF."""
    return naf.grouped()


@router.get("/search-companies", response_model=CompanySearchOut)
def search(
    naf: str = Query("68.31Z", pattern=r"^\d{2}\.\d{2}[A-Z]$"),
    code_postal: str | None = Query(default=None, pattern=r"^\d{5}$"),
    departement: str | None = Query(default=None, pattern=r"^(\d{2,3}|2[AB])$"),
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(1, ge=1, le=400),
    db: Session = Depends(get_db),
):
    """Trouve des entreprises actives (par défaut 68.31Z = agences immobilières)."""
    if not (code_postal or departement or q):
        raise HTTPException(422, "Indique un code postal, un département ou un mot-clé")
    try:
        data = search_companies(naf=naf, code_postal=code_postal, departement=departement, q=q, page=page)
    except CompanySearchError as exc:
        raise HTTPException(502, f"API Recherche d'entreprises indisponible : {exc}")

    sirens = [r["siren"] for r in data["results"]]
    known = set(db.scalars(select(Lead.siren).where(Lead.siren.in_(sirens)))) if sirens else set()
    for r in data["results"]:
        r["in_pipeline"] = r["siren"] in known
    return data


@router.get("/{lead_id}", response_model=LeadDetail)
def get_lead(lead_id: int, db: Session = Depends(get_db)):
    return _get_or_404(db, lead_id)


# ------------------------------------------------------------------ écriture
@router.post("", response_model=LeadOut, status_code=201)
def create_lead(payload: LeadIn, db: Session = Depends(get_db)):
    if dup := _find_duplicate(db, payload):
        raise HTTPException(409, f"Déjà dans le pipeline (lead #{dup.id})")
    lead = Lead(**_with_segment(payload.model_dump()))
    db.add(lead)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Déjà dans le pipeline")
    db.refresh(lead)
    return lead


@router.post("/ingest", response_model=IngestResult, dependencies=[Depends(require_api_key)])
def ingest(payload: list[LeadIngest] | LeadIngest, db: Session = Depends(get_db)):
    """Point d'entrée pour tes sources externes (formulaire, script, n8n...).
    Header requis : X-API-Key. Accepte un lead ou une liste. Les doublons
    (SIREN, email ou nom + code postal) sont ignorés."""
    items = payload if isinstance(payload, list) else [payload]
    created, skipped = [], 0
    for item in items:
        if _find_duplicate(db, item):
            skipped += 1
            continue
        lead = Lead(**_with_segment(item.model_dump()), status="new")
        db.add(lead)
        db.flush()
        created.append(lead)
    db.commit()
    return {"created": len(created), "skipped": skipped, "ids": [l.id for l in created]}


@router.patch("/{lead_id}", response_model=LeadOut)
def update_lead(lead_id: int, payload: LeadUpdate, db: Session = Depends(get_db)):
    lead = _get_or_404(db, lead_id)
    changes = payload.model_dump(exclude_unset=True)
    if "status" in changes and changes["status"] != lead.status:
        lead.activities.append(
            LeadActivity(kind="status", content=f"{lead.status} → {changes['status']}")
        )
    for field, value in changes.items():
        setattr(lead, field, value)
    db.commit()
    db.refresh(lead)
    return lead


@router.delete("/{lead_id}", status_code=204)
def delete_lead(lead_id: int, db: Session = Depends(get_db)):
    db.delete(_get_or_404(db, lead_id))
    db.commit()
    return Response(status_code=204)


@router.post("/{lead_id}/activities", response_model=LeadActivityOut, status_code=201)
def add_activity(lead_id: int, payload: LeadActivityIn, db: Session = Depends(get_db)):
    lead = _get_or_404(db, lead_id)
    activity = LeadActivity(**payload.model_dump())
    lead.activities.append(activity)
    db.commit()
    db.refresh(activity)
    return activity
