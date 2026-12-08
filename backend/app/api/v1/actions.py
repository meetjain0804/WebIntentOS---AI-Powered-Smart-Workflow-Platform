from fastapi import APIRouter, Depends

from app.core.dependencies import current_user
from app.core.permissions import permissions_for
from app.services.actions.registry import ActionMetadata, registry

router = APIRouter(prefix='/actions', tags=['Actions'])


@router.get('', response_model=list[ActionMetadata])
def list_actions(user=Depends(current_user)):
    allowed = permissions_for(user)
    return [action.metadata() for action in registry.list() if action.permission in allowed]
