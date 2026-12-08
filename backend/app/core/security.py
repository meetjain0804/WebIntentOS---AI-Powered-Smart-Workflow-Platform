from datetime import timedelta
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
import jwt

from app.core.config import get_settings
from app.database.base import utcnow

hasher = PasswordHasher()
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))


def hash_password(password):
    return hasher.hash(password)


def verify_password(password, password_hash):
    try:
        return hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def create_token(user_id):
    config = get_settings()
    now = utcnow()
    expires = now + timedelta(minutes=config.access_token_expire_minutes)
    token = jwt.encode({'sub': str(user_id), 'iat': now, 'exp': expires, 'type': 'access',
                        'iss': 'webintentos', 'aud': 'webintentos-api'},
                       config.jwt_secret_key.get_secret_value(), algorithm=config.jwt_algorithm)
    return {'access_token': token, 'token_type': 'bearer',
            'expires_in': config.access_token_expire_minutes * 60, 'expires_at': expires}
