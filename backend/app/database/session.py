from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

database_url = get_settings().database_url
engine = create_engine(database_url, pool_pre_ping=True,
                       connect_args={'connect_timeout': 5} if database_url.startswith('postgresql') else {})
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


@event.listens_for(Session, 'after_rollback')
def cleanup_report_files(session):
    for path in session.info.pop('pending_report_files', []):
        path.unlink(missing_ok=True)


@event.listens_for(Session, 'after_commit')
def keep_report_files(session):
    session.info.pop('pending_report_files', None)


def get_db():
    # Routes use function-scoped dependencies: commit must finish before sending a response.
    with SessionLocal() as session:
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise
