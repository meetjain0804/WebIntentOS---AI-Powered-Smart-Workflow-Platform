"""Add explicit draft rejection, step verification, report dates and audit correlation.

Revision ID: c84e41b6a203
Revises: b1732a91ce04
"""
from alembic import op
import sqlalchemy as sa

revision = 'c84e41b6a203'
down_revision = 'b1732a91ce04'
branch_labels = None
depends_on = None


def upgrade():
    op.drop_constraint(op.f('ck_workflow_drafts_valid_status'), 'workflow_drafts', type_='check')
    op.create_check_constraint(op.f('ck_workflow_drafts_valid_status'), 'workflow_drafts',
                               "status IN ('validated', 'rejected', 'running', 'completed', 'failed')")
    op.add_column('workflow_drafts', sa.Column('rejected_by', sa.Uuid(), nullable=True))
    op.add_column('workflow_drafts', sa.Column('rejected_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('workflow_drafts', sa.Column('rejection_reason', sa.String(length=500), nullable=True))
    op.create_foreign_key(op.f('fk_workflow_drafts_rejected_by_users'), 'workflow_drafts',
                          'users', ['rejected_by'], ['id'])
    op.add_column('workflow_steps', sa.Column('verification_status', sa.String(length=40),
                                             nullable=False, server_default='unavailable'))
    op.add_column('workflow_steps', sa.Column('verification_details', sa.JSON(), nullable=False,
                                             server_default=sa.text("'{}'::json")))
    op.alter_column('workflow_steps', 'verification_status', server_default=None)
    op.alter_column('workflow_steps', 'verification_details', server_default=None)
    op.add_column('generated_reports', sa.Column('start_date', sa.Date(), nullable=True))
    op.add_column('generated_reports', sa.Column('end_date', sa.Date(), nullable=True))
    op.add_column('audit_logs', sa.Column('correlation_id', sa.Uuid(), nullable=True))
    op.create_index(op.f('ix_audit_logs_correlation_id'), 'audit_logs', ['correlation_id'])


def downgrade():
    op.drop_index(op.f('ix_audit_logs_correlation_id'), table_name='audit_logs')
    op.drop_column('audit_logs', 'correlation_id')
    op.drop_column('generated_reports', 'end_date')
    op.drop_column('generated_reports', 'start_date')
    op.drop_column('workflow_steps', 'verification_details')
    op.drop_column('workflow_steps', 'verification_status')
    op.drop_constraint(op.f('fk_workflow_drafts_rejected_by_users'), 'workflow_drafts', type_='foreignkey')
    op.drop_column('workflow_drafts', 'rejection_reason')
    op.drop_column('workflow_drafts', 'rejected_at')
    op.drop_column('workflow_drafts', 'rejected_by')
    op.drop_constraint(op.f('ck_workflow_drafts_valid_status'), 'workflow_drafts', type_='check')
    op.create_check_constraint(op.f('ck_workflow_drafts_valid_status'), 'workflow_drafts',
                               "status IN ('validated', 'running', 'completed', 'failed')")
