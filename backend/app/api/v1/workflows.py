from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import require_permission
from app.core.permissions import is_admin
from app.database.session import get_db
from app.models import WorkflowDraft, WorkflowRun
from app.repositories.business import paginate
from app.schemas.common import Approval, DraftCreate, DraftOut, Page, Pagination, RecoveryEligibility, Rejection, RunOut
from app.services.workflows import service

router = APIRouter(prefix='/workflows', tags=['Workflows'])


@router.post('/drafts', response_model=DraftOut, status_code=201)
def create(data: DraftCreate, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.execute'))):
    return service.create_draft(db, user, data)


@router.get('/drafts', response_model=Page[DraftOut])
def drafts(params: Annotated[Pagination, Query()], db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.view'))):
    query = select(WorkflowDraft).order_by(WorkflowDraft.created_at.desc(), WorkflowDraft.id)
    if not is_admin(user):
        query = query.where(WorkflowDraft.user_id == user.id)
    return paginate(db, query, params)


@router.get('/drafts/{draft_id}', response_model=DraftOut)
def draft(draft_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.view'))):
    return service.owned_draft(db, user, draft_id)


@router.post('/drafts/{draft_id}/approve', response_model=DraftOut)
def approve(draft_id: UUID, data: Approval, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.approve'))):
    return service.approve(db, user, draft_id)


@router.post('/drafts/{draft_id}/reject', response_model=DraftOut)
def reject(draft_id: UUID, data: Rejection, db: Session = Depends(get_db, scope='function'),
           user=Depends(require_permission('workflows.approve'))):
    return service.reject(db, user, draft_id, data.reason)


@router.post('/drafts/{draft_id}/execute', response_model=RunOut)
def execute(draft_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.execute'))):
    return service.execute(db, user, draft_id)


@router.get('/runs', response_model=Page[RunOut])
def runs(params: Annotated[Pagination, Query()], db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.view'))):
    query = select(WorkflowRun).order_by(WorkflowRun.started_at.desc(), WorkflowRun.id)
    if not is_admin(user):
        query = query.where(WorkflowRun.user_id == user.id)
    return paginate(db, query, params)


@router.get('/runs/{run_id}', response_model=RunOut)
def run(run_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.view'))):
    return service.get_run(db, user, run_id)


@router.get('/runs/{run_id}/recovery', response_model=RecoveryEligibility)
def recovery(run_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.execute'))):
    return service.recovery_eligibility(db, user, run_id)


@router.post('/runs/{run_id}/resume', response_model=RunOut)
def resume(run_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('workflows.execute'))):
    return service.resume_run(db, user, run_id)
