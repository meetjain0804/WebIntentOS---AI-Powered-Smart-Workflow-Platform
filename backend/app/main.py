import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from starlette.exceptions import HTTPException

from app.api.v1 import actions, audit, auth, dashboard, intent, payments, products, reports, workflows
from app.core.config import get_settings
from app.database.session import engine
from app.services.actions.builtins import register_builtins
from app.services.actions.registry import registry
from app.services.llm.provider import LLMError

application_logger = logging.getLogger('app')
application_logger.setLevel(logging.INFO)
if not application_logger.handlers:
    application_logger.addHandler(logging.StreamHandler())

if not registry.list():
    register_builtins()

app = FastAPI(title='WebIntentOS API', version='0.2.0', description='Authenticated business APIs, AI intent planning, and validated workflow execution.')
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins,
                   allow_credentials=False, allow_methods=['GET', 'POST', 'PATCH', 'DELETE'],
                   allow_headers=['Authorization', 'Content-Type'])

for module in [auth, products, payments, reports, actions, workflows, audit, intent, dashboard]:
    app.include_router(module.router, prefix='/api/v1')


def error_response(status, code, message, details=None, headers=None):
    return JSONResponse(status_code=status, content={'error': {'code': code, 'message': message, 'details': details or []}}, headers=headers)


@app.exception_handler(LLMError)
async def llm_error(request: Request, exc: LLMError):
    logging.getLogger(__name__).warning('intent_provider_error code=%s', exc.code)
    return error_response(exc.status_code, exc.code, exc.message)


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    return error_response(exc.status_code, f'http_{exc.status_code}', exc.detail, headers=exc.headers)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # Exclude input and context to avoid echoing passwords or tokens.
    details = [{'location': list(e['loc']), 'type': e['type'], 'message': e['msg']} for e in exc.errors()]
    return error_response(422, 'validation_error', 'Request validation failed', details)


@app.exception_handler(IntegrityError)
async def conflict(request: Request, exc: IntegrityError):
    return error_response(409, 'conflict', 'Operation conflicts with existing data')


@app.exception_handler(Exception)
async def internal_error(request: Request, exc: Exception):
    logging.getLogger(__name__).error('Unhandled request error (%s)', type(exc).__name__)
    return error_response(500, 'internal_error', 'An internal error occurred')


@app.get('/health/live', tags=['Health'])
def live():
    return {'status': 'alive'}


@app.get('/health/ready', tags=['Health'])
def ready():
    try:
        with engine.connect() as connection:
            connection.execute(text('SELECT 1'))
    except SQLAlchemyError:
        return error_response(503, 'database_unavailable', 'Database is unavailable')
    return {'status': 'ready'}
