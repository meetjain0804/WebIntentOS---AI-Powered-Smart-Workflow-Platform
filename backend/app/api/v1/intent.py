from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import require_permission
from app.database.session import get_db
from app.schemas.intent import ClarificationResponse, IntentRequest, ReadyResponse
from app.services.intent.service import plan_instruction
from app.services.llm.provider import LLMProvider, get_llm_provider

router = APIRouter(prefix='/intent', tags=['AI Intent'])


@router.post('/plan', response_model=ReadyResponse | ClarificationResponse)
def plan(data: IntentRequest, user=Depends(require_permission('workflows.execute')),
         db: Session = Depends(get_db, scope='function'), provider: LLMProvider = Depends(get_llm_provider)):
    return plan_instruction(db, user, data, provider)
