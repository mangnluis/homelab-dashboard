from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import config
from ..db import get_db
from ..models import FinanceAccount, FinanceGoal, FinanceSettings, FinanceSnapshot
from ..schemas import (
    AccountIn,
    AccountOut,
    AccountUpdate,
    FinanceSettingsIn,
    FinanceSettingsOut,
    FinanceSummary,
    GoalIn,
    GoalOut,
    SnapshotBatch,
    SnapshotOut,
)
from ..services import finance
from ..services.money import parse_amount

router = APIRouter(prefix="/finance", tags=["finance"])


def _commit(db: Session, conflict_msg: str):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, conflict_msg)


# ------------------------------------------------------------------ comptes
@router.get("/accounts", response_model=list[AccountOut])
def list_accounts(db: Session = Depends(get_db)):
    return db.scalars(select(FinanceAccount).order_by(FinanceAccount.active.desc(), FinanceAccount.name)).all()


@router.post("/accounts", response_model=AccountOut, status_code=201)
def create_account(payload: AccountIn, db: Session = Depends(get_db)):
    account = FinanceAccount(**payload.model_dump())
    db.add(account)
    _commit(db, "Un compte porte déjà ce nom")
    db.refresh(account)
    return account


@router.patch("/accounts/{account_id}", response_model=AccountOut)
def update_account(account_id: int, payload: AccountUpdate, db: Session = Depends(get_db)):
    account = db.get(FinanceAccount, account_id)
    if account is None:
        raise HTTPException(404, "Compte introuvable")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(account, field, value)
    _commit(db, "Un compte porte déjà ce nom")
    db.refresh(account)
    return account


@router.delete("/accounts/{account_id}", status_code=204)
def delete_account(account_id: int, db: Session = Depends(get_db)):
    account = db.get(FinanceAccount, account_id)
    if account is None:
        raise HTTPException(404, "Compte introuvable")
    db.delete(account)
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ soldes mensuels
@router.get("/snapshots", response_model=list[SnapshotOut])
def list_snapshots(months: int = Query(24, ge=1, le=240), db: Session = Depends(get_db)):
    since = finance.add_months(date.today().replace(day=1), -(months - 1))
    stmt = select(FinanceSnapshot).where(FinanceSnapshot.month >= since).order_by(FinanceSnapshot.month)
    return db.scalars(stmt).all()


@router.put("/snapshots", response_model=list[SnapshotOut])
def save_month(payload: SnapshotBatch, db: Session = Depends(get_db)):
    """Enregistre (ou remplace) les soldes de plusieurs comptes pour un mois."""
    saved = []
    for item in payload.balances:
        if db.get(FinanceAccount, item.account_id) is None:
            raise HTTPException(404, f"Compte {item.account_id} introuvable")
        snap = db.scalar(
            select(FinanceSnapshot).where(
                FinanceSnapshot.account_id == item.account_id,
                FinanceSnapshot.month == payload.month,
            )
        )
        if snap is None:
            snap = FinanceSnapshot(account_id=item.account_id, month=payload.month, balance=item.balance)
            db.add(snap)
        else:
            snap.balance = item.balance
        saved.append(snap)
    db.commit()
    return saved


# ------------------------------------------------------------------ objectifs
@router.get("/goals", response_model=list[GoalOut])
def list_goals(db: Session = Depends(get_db)):
    return db.scalars(select(FinanceGoal).order_by(FinanceGoal.target_amount)).all()


@router.post("/goals", response_model=GoalOut, status_code=201)
def create_goal(payload: GoalIn, db: Session = Depends(get_db)):
    goal = FinanceGoal(**payload.model_dump())
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return goal


@router.delete("/goals/{goal_id}", status_code=204)
def delete_goal(goal_id: int, db: Session = Depends(get_db)):
    goal = db.get(FinanceGoal, goal_id)
    if goal is None:
        raise HTTPException(404, "Objectif introuvable")
    db.delete(goal)
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ réglages
SETTINGS_ID = 1


def _settings(db: Session) -> FinanceSettings | None:
    return db.get(FinanceSettings, SETTINGS_ID)


@router.get("/settings", response_model=FinanceSettingsOut)
def get_settings(db: Session = Depends(get_db)):
    row = _settings(db)
    return {"planned_monthly_saving": row.planned_monthly_saving if row else None}


@router.put("/settings", response_model=FinanceSettingsOut)
def save_settings(payload: FinanceSettingsIn, db: Session = Depends(get_db)):
    row = _settings(db) or FinanceSettings(id=SETTINGS_ID)
    row.planned_monthly_saving = payload.planned_monthly_saving
    db.merge(row)
    db.commit()
    return payload


# ------------------------------------------------------------------ synthèse
@router.get("/summary", response_model=FinanceSummary)
def summary(
    monthly_saving: str | None = Query(
        default=None, description="Simuler une épargne mensuelle (accepte « 1 200 », « 350,50 € »)"),
    db: Session = Depends(get_db),
):
    try:
        override = parse_amount(monthly_saving)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    settings = _settings(db)
    return finance.summarize(
        accounts=db.scalars(select(FinanceAccount)).all(),
        snapshots=db.scalars(select(FinanceSnapshot)).all(),
        goals=db.scalars(select(FinanceGoal).order_by(FinanceGoal.target_amount)).all(),
        horizon=config.FINANCE_HORIZON,
        monthly_saving_override=override,
        planned_saving=settings.planned_monthly_saving if settings else None,
    )
