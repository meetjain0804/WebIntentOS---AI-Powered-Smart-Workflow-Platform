from uuid import UUID

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.permissions import check_permission
from app.database.session import get_db
from app.models import User

bearer = HTTPBearer(auto_error=False)


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db, scope='function')):
    error = HTTPException(401, 'Invalid or expired credentials', headers={'WWW-Authenticate': 'Bearer'})
    if not credentials:
        raise error
    config = get_settings()
    try:
        payload = jwt.decode(credentials.credentials, config.jwt_secret_key.get_secret_value(),
                             algorithms=[config.jwt_algorithm], audience='webintentos-api', issuer='webintentos',
                             options={'require': ['sub', 'exp', 'iat', 'type']})
        if payload['type'] != 'access':
            raise error
        user_id = UUID(payload['sub'])
    except (jwt.PyJWTError, ValueError, TypeError):
        raise error
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise error
    return user


def require_permission(permission):
    def dependency(user: User = Depends(current_user)):
        check_permission(user, permission)
        return user
    return dependency
