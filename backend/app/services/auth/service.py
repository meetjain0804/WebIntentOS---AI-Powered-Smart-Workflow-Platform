from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.permissions import permissions_for
from app.core.security import DUMMY_HASH, create_token, hash_password, verify_password
from app.models import Role, User
from app.services.audit.service import record


def user_info(user):
    return dict(id=user.id, name=user.name, email=user.email, is_active=user.is_active,
                roles=sorted(r.name for r in user.roles), permissions=sorted(permissions_for(user)))


def register(db, data):
    role = db.scalar(select(Role).where(Role.name == 'Support'))
    if not role:
        raise HTTPException(503, 'Initialize roles before registration')
    user = User(name=data.name, email=str(data.email).lower(), password_hash=hash_password(data.password), roles=[role])
    try:
        with db.begin_nested():
            db.add(user)
            db.flush()
    except IntegrityError:
        raise HTTPException(409, 'Email already registered')
    record(db, user, 'auth.register', 'user', user.id)
    return user_info(user)


def login(db, data):
    user = db.scalar(select(User).where(User.email == str(data.email).lower()))
    valid = verify_password(data.password, user.password_hash if user else DUMMY_HASH)
    if not valid or not user or not user.is_active:
        raise HTTPException(401, 'Invalid email or password', headers={'WWW-Authenticate': 'Bearer'})
    record(db, user, 'auth.login', 'user', user.id)
    return create_token(user.id)
