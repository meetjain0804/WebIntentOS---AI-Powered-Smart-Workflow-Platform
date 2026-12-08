from sqlalchemy import func, select

from app.core.permissions import is_admin, permissions_for
from app.models import GeneratedReport, Payment, Product, User, WorkflowDraft, WorkflowRun


def summary(db, user):
    permissions = permissions_for(user)
    data = {'products': None, 'payments': None, 'workflows': None,
            'recent_payment_failures': [], 'recent_runs': [], 'recent_reports': [],
            'pending_drafts': []}
    if 'products.view' in permissions:
        total, active, in_stock = db.execute(select(
            func.count(Product.id),
            func.count(Product.id).filter(Product.is_active.is_(True)),
            func.count(Product.id).filter(Product.is_active.is_(True), Product.stock_quantity > 0),
        )).one()
        data['products'] = {'total': total, 'active': active, 'inactive': total - active,
                            'in_stock': in_stock, 'out_of_stock': active - in_stock}
    if 'payments.view' in permissions:
        total, successful, failed, pending, refunded, amount, success_amount = db.execute(select(
            func.count(Payment.id),
            func.count(Payment.id).filter(Payment.status == 'successful'),
            func.count(Payment.id).filter(Payment.status == 'failed'),
            func.count(Payment.id).filter(Payment.status == 'pending'),
            func.count(Payment.id).filter(Payment.status == 'refunded'),
            func.coalesce(func.sum(Payment.amount), 0),
            func.coalesce(func.sum(Payment.amount).filter(Payment.status == 'successful'), 0),
        )).one()
        data['payments'] = {'total': total, 'successful': successful, 'failed': failed,
                            'pending': pending, 'refunded': refunded,
                            'total_amount': amount, 'successful_amount': success_amount}
        failures = db.scalars(select(Payment).where(Payment.status == 'failed')
                              .order_by(Payment.created_at.desc(), Payment.id).limit(5)).all()
        data['recent_payment_failures'] = [
            {'id': payment.id, 'payment_reference': payment.payment_reference,
             'amount': payment.amount, 'created_at': payment.created_at}
            for payment in failures]
    if 'workflows.view' in permissions:
        runs = select(WorkflowRun)
        if not is_admin(user):
            runs = runs.where(WorkflowRun.user_id == user.id)
        counts_query = select(
            func.count(WorkflowRun.id),
            func.count(WorkflowRun.id).filter(WorkflowRun.status == 'failed'),
            func.count(WorkflowRun.id).filter(WorkflowRun.status == 'completed'),
            func.count(WorkflowRun.id).filter(WorkflowRun.status == 'running'),
        )
        if not is_admin(user):
            counts_query = counts_query.where(WorkflowRun.user_id == user.id)
        total_runs, failed_runs, completed_runs, running_runs = db.execute(counts_query).one()
        pending_query = select(func.count(WorkflowDraft.id)).where(
            WorkflowDraft.status == 'validated',
            WorkflowDraft.requires_confirmation.is_(True),
            WorkflowDraft.approved_at.is_(None))
        if not is_admin(user):
            pending_query = pending_query.where(WorkflowDraft.user_id == user.id)
        pending = db.scalar(pending_query)
        pending_rows = select(WorkflowDraft).where(
            WorkflowDraft.status == 'validated', WorkflowDraft.requires_confirmation.is_(True),
            WorkflowDraft.approved_at.is_(None))
        if not is_admin(user):
            pending_rows = pending_rows.where(WorkflowDraft.user_id == user.id)
        data['pending_drafts'] = [
            {'id': draft.id, 'workflow_name': draft.workflow_name, 'created_at': draft.created_at}
            for draft in db.scalars(pending_rows.order_by(WorkflowDraft.created_at.desc()).limit(5)).all()]
        data['workflows'] = {'total_runs': total_runs, 'failed_runs': failed_runs,
                             'completed_runs': completed_runs, 'running_runs': running_runs,
                             'pending_approvals': pending}
        recent = db.scalars(runs.order_by(WorkflowRun.started_at.desc(), WorkflowRun.id).limit(5)).all()
        data['recent_runs'] = [{'id': run.id, 'draft_id': run.draft_id,
                                'workflow_name': run.workflow_name, 'status': run.status,
                                'started_at': run.started_at} for run in recent]
    if 'reports.view' in permissions:
        reports = select(GeneratedReport, User.name).join(User, User.id == GeneratedReport.user_id)
        if not is_admin(user):
            reports = reports.where(GeneratedReport.user_id == user.id)
        recent = db.execute(reports.order_by(GeneratedReport.created_at.desc(), GeneratedReport.id).limit(5)).all()
        data['recent_reports'] = [
            {'id': report.id, 'report_name': report.report_name, 'created_at': report.created_at,
             'created_by': name} for report, name in recent]
    return data
