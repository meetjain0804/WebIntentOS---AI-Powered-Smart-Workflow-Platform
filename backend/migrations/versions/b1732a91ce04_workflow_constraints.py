"""Enforce workflow state and step invariants.

Revision ID: b1732a91ce04
Revises: 99958773fc70
"""
from alembic import op

revision = 'b1732a91ce04'
down_revision = '99958773fc70'
branch_labels = None
depends_on = None


def upgrade():
    op.create_check_constraint(op.f('ck_workflow_drafts_valid_status'), 'workflow_drafts', "status IN ('validated', 'running', 'completed', 'failed')")
    op.create_check_constraint(op.f('ck_workflow_runs_valid_status'), 'workflow_runs', "status IN ('running', 'completed', 'failed')")
    op.create_check_constraint(op.f('ck_workflow_steps_valid_status'), 'workflow_steps', "status IN ('pending', 'running', 'completed', 'failed', 'skipped')")
    op.create_check_constraint(op.f('ck_workflow_steps_positive_step'), 'workflow_steps', 'step_number > 0')
    op.create_unique_constraint('uq_workflow_steps_run_id_step_key', 'workflow_steps', ['run_id', 'step_key'])


def downgrade():
    op.drop_constraint('uq_workflow_steps_run_id_step_key', 'workflow_steps', type_='unique')
    op.drop_constraint(op.f('ck_workflow_steps_positive_step'), 'workflow_steps', type_='check')
    op.drop_constraint(op.f('ck_workflow_steps_valid_status'), 'workflow_steps', type_='check')
    op.drop_constraint(op.f('ck_workflow_runs_valid_status'), 'workflow_runs', type_='check')
    op.drop_constraint(op.f('ck_workflow_drafts_valid_status'), 'workflow_drafts', type_='check')
