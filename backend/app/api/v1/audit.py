from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from pydantic import model_validator

from app.core.dependencies import require_permission
from app.core.permissions import is_admin
from app.database.session import get_db
from app.models import AuditLog
from app.repositories.business import date_conditions, paginate
from app.schemas.common import AuditOut, Page, Pagination

router = APIRouter(prefix='/audit', tags=['Audit'])


class AuditSearch(Pagination):
    action_name: str | None = None
    status: str | None = None
    resource_type: str | None = None
    user_id: UUID | None = None
    workflow_run_id: UUID | None = None
    correlation_id: UUID | None = None
    start_date: date | None = None
    end_date: date | None = None

    @model_validator(mode='after')
    def valid_dates(self):
        if self.end_date == date.max or (self.start_date and self.end_date and self.start_date > self.end_date):
            raise ValueError('Invalid date range')
        return self


@router.get('', response_model=Page[AuditOut])
def audit(params: Annotated[AuditSearch, Query()], db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('audit.view'))):
    query = select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id)
    if not is_admin(user):
        query = query.where(AuditLog.user_id == user.id)
    for key in ['action_name', 'status', 'resource_type', 'user_id', 'workflow_run_id', 'correlation_id']:
        if getattr(params, key) is not None:
            query = query.where(getattr(AuditLog, key) == getattr(params, key))
    query = query.where(*date_conditions(AuditLog.created_at, params.start_date, params.end_date))
    return paginate(db, query, params)
