from fastapi.encoders import jsonable_encoder

from app.models import AuditLog, WorkflowRun

SECRET_KEYS = {'password', 'password_hash', 'access_token', 'token', 'jwt_secret_key', 'authorization', 'secret'}


def redact(value):
    if isinstance(value, dict):
        return {k: '[REDACTED]' if any(s in k.lower() for s in SECRET_KEYS) else redact(v) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v) for v in value]
    return value


def record(db, user, action, resource_type, resource_id=None, status='completed', before=None, after=None, run_id=None, details=None, correlation_id=None):
    if correlation_id is None and run_id is not None:
        run = db.get(WorkflowRun, run_id)
        correlation_id = run.draft_id if run else None
    log = AuditLog(user_id=user.id if user else None, action_name=action, resource_type=resource_type,
                   resource_id=str(resource_id) if resource_id else None, status=status, workflow_run_id=run_id,
                   correlation_id=correlation_id,
                   before_state=redact(jsonable_encoder(before)), after_state=redact(jsonable_encoder(after)),
                   details=redact(jsonable_encoder(details or {})))
    db.add(log)
    return log
