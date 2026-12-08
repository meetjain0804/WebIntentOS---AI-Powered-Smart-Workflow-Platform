from datetime import timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select

from app.core.permissions import check_owner, check_permission
from app.database.base import utcnow
from app.models import WorkflowDraft, WorkflowRun, WorkflowStep
from app.repositories.business import get_or_404
from app.schemas.common import Plan
from app.services.actions.registry import ActionContext, registry
from app.services.audit.service import record
from app.services.verification.service import ResultVerifier
from app.services.workflows.references import resolve_references, validate_reference

def validate_plan(plan, user):
    by_key = {step.key: step for step in plan.steps}
    if len(by_key) != len(plan.steps):
        raise HTTPException(422, 'Step keys must be unique')
    requires_confirmation = False
    for step in plan.steps:
        action = registry.lookup(step.action_name)
        check_permission(user, action.permission)
        candidate = dict(step.inputs)
        for target, reference in step.input_refs.items():
            candidate[target] = validate_reference(step, target, reference, by_key).placeholder
        registry.validate(step.action_name, candidate)
        requires_confirmation |= action.requires_confirmation
        if len(set(step.depends_on)) != len(step.depends_on) or any(key not in by_key for key in step.depends_on):
            raise HTTPException(422, 'Invalid or duplicate step dependency')
    ordered, visited, visiting = [], set(), set()

    def visit(key):
        if key in visiting:
            raise HTTPException(422, 'Circular workflow dependency')
        if key in visited:
            return
        visiting.add(key)
        for dependency in by_key[key].depends_on:
            visit(dependency)
        visiting.remove(key)
        visited.add(key)
        ordered.append(by_key[key])

    for key in by_key:
        visit(key)
    return ordered, requires_confirmation


def create_draft(db, user, data, correlation_id=None):
    check_permission(user, 'workflows.execute')
    _, confirmation = validate_plan(data.plan, user)
    draft = WorkflowDraft(**({'id': correlation_id} if correlation_id else {}),
                           user_id=user.id, workflow_name=data.workflow_name, original_prompt=data.original_prompt,
                           intent_json=data.intent_json, plan_json=data.plan.model_dump(mode='json'),
                           requires_confirmation=confirmation)
    db.add(draft)
    db.flush()
    record(db, user, 'workflows.create_draft', 'workflow_draft', draft.id, correlation_id=draft.id)
    return draft


def owned_draft(db, user, identity, lock=False):
    query = select(WorkflowDraft).where(WorkflowDraft.id == identity)
    if lock:
        query = query.with_for_update()
    draft = db.scalar(query)
    if not draft:
        raise HTTPException(404, 'Resource not found')
    check_owner(draft, user)
    return draft


def approve(db, user, identity):
    check_permission(user, 'workflows.approve')
    draft = owned_draft(db, user, identity, lock=True)
    if draft.status != 'validated':
        raise HTTPException(409, 'Only validated drafts can be approved')
    validate_plan(Plan.model_validate(draft.plan_json), user)
    draft.approved_by = user.id
    draft.approved_at = utcnow()
    record(db, user, 'workflows.approve', 'workflow_draft', draft.id,
           details={'approved': True}, correlation_id=draft.id)
    return draft


def reject(db, user, identity, reason):
    check_permission(user, 'workflows.approve')
    draft = owned_draft(db, user, identity, lock=True)
    if draft.status != 'validated':
        raise HTTPException(409, 'Only validated drafts can be rejected')
    draft.status = 'rejected'
    draft.approved_by = None
    draft.approved_at = None
    draft.rejected_by = user.id
    draft.rejected_at = utcnow()
    draft.rejection_reason = reason
    record(db, user, 'workflows.reject', 'workflow_draft', draft.id, status='rejected',
           details={'reason': reason}, correlation_id=draft.id)
    return draft


def execute(db, user, identity):
    check_permission(user, 'workflows.execute')
    draft = owned_draft(db, user, identity, lock=True)
    if draft.status == 'rejected':
        raise HTTPException(409, 'Rejected workflows cannot execute')
    # Recheck permissions even on repeated calls; tokens never carry trusted roles.
    ordered, requires_confirmation = validate_plan(Plan.model_validate(draft.plan_json), user)
    existing = db.scalar(select(WorkflowRun).where(WorkflowRun.draft_id == draft.id))
    if existing:
        return existing
    if requires_confirmation and (not draft.approved_by or not draft.approved_at):
        raise HTTPException(409, 'Approve this workflow before execution')
    run = WorkflowRun(draft_id=draft.id, user_id=draft.user_id, status='running', started_at=utcnow())
    db.add(run)
    db.flush()
    draft.status = 'running'
    for number, step in enumerate(ordered, 1):
        db.add(WorkflowStep(run_id=run.id, step_number=number, step_key=step.key,
                            action_name=step.action_name, input_json=step.inputs, status='pending'))
    record(db, user, 'workflows.execute', 'workflow_run', run.id, status='running', run_id=run.id)
    # Persist run and pending steps before doing work. A crash leaves an observable running run.
    db.commit()
    return process_run(db, user, draft, run, ordered)


def process_run(db, user, draft, run, ordered):
    steps = db.scalars(select(WorkflowStep).where(WorkflowStep.run_id == run.id).order_by(WorkflowStep.step_number)).all()
    failed = False
    outputs = {step.step_key: step.output_json for step in steps if step.status == 'completed'}
    statuses = {step.step_key: 'completed' for step in steps if step.status == 'completed'}
    plan_steps = {item.key: item for item in ordered}
    for step in steps:
        if step.status == 'completed':
            continue
        plan_step = plan_steps[step.step_key]
        if any(statuses.get(key) != 'completed' for key in plan_step.depends_on):
            step.status = 'skipped'
            step.error_message = 'A required dependency did not complete'
            step.verification_status = 'unavailable'
            statuses[step.step_key] = 'skipped'
            failed = True
            continue
        step.status = 'running'
        step.started_at = utcnow()
        db.commit()
        try:
            # Fresh database roles and account state for every step.
            db.expire(user)
            check_permission(user, 'workflows.execute')
            inputs = resolve_references(plan_step, outputs, plan_steps)
            result = registry.execute(step.action_name, inputs,
                                      ActionContext(db, user, run.id, bool(draft.approved_at)))
            step.input_json = inputs
            verification, details = ResultVerifier().verify_postcondition(
                db, step.action_name, inputs, result.data, user)
            step.verification_status = verification
            step.verification_details = details
            step.output_json = result.model_dump(mode='json')
            step.status = 'completed'
            step.completed_at = utcnow()
            record(db, user, step.action_name, 'workflow_step', step.id, run_id=run.id,
                   details={'verification_status': verification})
            db.commit()
            statuses[step.step_key] = 'completed'
            outputs[step.step_key] = step.output_json
        except Exception as exc:
            db.rollback()
            # Never persist raw exception strings from drivers or arbitrary handlers.
            message = str(exc.detail) if isinstance(exc, HTTPException) else 'Action execution failed'
            step.status = 'failed'
            step.error_message = message
            step.output_json = {'action_name': step.action_name, 'status': 'failed', 'data': None, 'error': message}
            step.completed_at = utcnow()
            step.verification_status = 'failed' if 'verification failed' in message else 'unavailable'
            step.verification_details = {'reason': message}
            run.error_message = message
            record(db, user, step.action_name, 'workflow_step', step.id, status='failed', run_id=run.id, details={'error': message})
            failed = True
            statuses[step.step_key] = 'failed'
    run.status = 'failed' if failed else 'completed'
    run.completed_at = utcnow()
    draft.status = run.status
    record(db, user, 'workflows.finish', 'workflow_run', run.id, status=run.status, run_id=run.id)
    db.commit()
    db.refresh(run)
    return run


def recovery_eligibility(db, user, identity):
    check_permission(user, 'workflows.execute')
    run = get_run(db, user, identity)
    if run.status == 'completed':
        return {'eligible': False, 'reason': 'Completed workflows cannot be replayed'}
    cutoff = utcnow() - timedelta(minutes=5)
    if run.status == 'running':
        started = run.started_at if run.started_at.tzinfo else run.started_at.replace(tzinfo=timezone.utc)
        if started > cutoff:
            return {'eligible': False, 'reason': 'Workflow is still within its active execution window'}
    for step in run.steps:
        if step.status in {'failed', 'running'} and not registry.lookup(step.action_name).idempotent:
            return {'eligible': False, 'reason': 'An attempted non-idempotent action needs manual review'}
    return {'eligible': True, 'reason': 'Incomplete steps can be resumed without replaying completed actions'}


def resume_run(db, user, identity):
    check_permission(user, 'workflows.execute')
    run = get_run(db, user, identity)
    draft = owned_draft(db, user, run.draft_id, lock=True)
    run = db.scalar(select(WorkflowRun).where(WorkflowRun.id == identity).with_for_update())
    eligibility = recovery_eligibility(db, user, identity)
    if not eligibility['eligible']:
        raise HTTPException(409, eligibility['reason'])
    ordered, requires_confirmation = validate_plan(Plan.model_validate(draft.plan_json), user)
    if draft.status == 'rejected' or (requires_confirmation and not draft.approved_at):
        raise HTTPException(409, 'Workflow approval is required for recovery')
    for step in run.steps:
        if step.status != 'completed':
            step.status = 'pending'
            step.error_message = None
            step.output_json = None
            step.started_at = None
            step.completed_at = None
            step.verification_status = 'pending'
            step.verification_details = {}
    run.status = 'running'
    run.completed_at = None
    run.error_message = None
    draft.status = 'running'
    record(db, user, 'workflows.resume', 'workflow_run', run.id, status='running', run_id=run.id)
    db.commit()
    return process_run(db, user, draft, run, ordered)


def get_run(db, user, identity):
    run = get_or_404(db, WorkflowRun, identity)
    check_owner(run, user)
    return run
