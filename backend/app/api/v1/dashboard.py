from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import current_user
from app.database.session import get_db
from app.schemas.common import DashboardSummary
from app.services.dashboard.service import summary

router = APIRouter(prefix='/dashboard', tags=['Dashboard'])


@router.get('/summary', response_model=DashboardSummary)
def dashboard_summary(db: Session = Depends(get_db, scope='function'),
                      user=Depends(current_user)):
    return summary(db, user)
