from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import require_permission
from app.database.session import get_db
from app.models import Payment
from app.repositories.business import get_or_404, payments
from app.schemas.common import EventOut, FailureContext, Page, PaymentOut, PaymentSearch
from app.services.business import failure_context

router = APIRouter(prefix='/payments', tags=['Payments'])


@router.get('', response_model=Page[PaymentOut])
def search(params: Annotated[PaymentSearch, Query()], db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('payments.view'))):
    return payments(db, params)


@router.get('/{payment_id}', response_model=PaymentOut)
def details(payment_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('payments.view'))):
    return get_or_404(db, Payment, payment_id)


@router.get('/{payment_id}/events', response_model=list[EventOut])
def events(payment_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('payments.investigate'))):
    return get_or_404(db, Payment, payment_id).events


@router.get('/{payment_id}/failure-context', response_model=FailureContext)
def context(payment_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('payments.investigate'))):
    return failure_context(db, payment_id)
