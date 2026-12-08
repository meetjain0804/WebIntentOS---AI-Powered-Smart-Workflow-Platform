from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.dependencies import require_permission
from app.database.session import get_db
from app.schemas.common import DateRange, Page, Pagination, ReportHistoryOut, ReportOut, SalesSummary, SalesTrendPoint
from app.services.reports import service

router = APIRouter(prefix='/reports', tags=['Reports'])


@router.get('/sales/summary', response_model=SalesSummary)
def summary(dates: Annotated[DateRange, Query()], db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('reports.view'))):
    return service.summary(db, dates)


@router.post('/sales/export', response_model=ReportOut, status_code=201)
def export(dates: DateRange, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('reports.generate'))):
    # This explicit user POST is the direct-operation confirmation.
    return service.export(db, user, dates)


@router.get('/trends', response_model=list[SalesTrendPoint])
def trends(dates: Annotated[DateRange, Query()], db: Session = Depends(get_db, scope='function'),
           user=Depends(require_permission('reports.view'))):
    return service.trends(db, dates)


@router.get('/history', response_model=Page[ReportHistoryOut])
def history(params: Annotated[Pagination, Query()], db: Session = Depends(get_db, scope='function'),
            user=Depends(require_permission('reports.view'))):
    return service.history(db, user, params)


@router.get('/{report_id}/download')
def download(report_id: UUID, db: Session = Depends(get_db, scope='function'), user=Depends(require_permission('reports.view'))):
    path, name = service.download(db, user, report_id)
    return FileResponse(path, filename=name, media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
