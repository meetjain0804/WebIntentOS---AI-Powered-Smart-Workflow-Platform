from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import current_user
from app.database.session import get_db
from app.schemas.common import Login, Register, TokenOut, UserOut
from app.services.auth import service

router = APIRouter(prefix='/auth', tags=['Authentication'])


@router.post('/register', response_model=UserOut, status_code=201)
def register(data: Register, db: Session = Depends(get_db, scope='function')):
    return service.register(db, data)


@router.post('/login', response_model=TokenOut)
def login(data: Login, db: Session = Depends(get_db, scope='function')):
    return service.login(db, data)


@router.get('/me', response_model=UserOut)
def me(user=Depends(current_user)):
    return service.user_info(user)
