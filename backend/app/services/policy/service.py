from fastapi import HTTPException

from app.core.permissions import check_permission


class PolicyService:
    def authorize(self, user, action, approved=False):
        check_permission(user, action.permission)
        if action.requires_confirmation and not approved:
            raise HTTPException(409, 'Explicit workflow approval is required')


policy = PolicyService()
