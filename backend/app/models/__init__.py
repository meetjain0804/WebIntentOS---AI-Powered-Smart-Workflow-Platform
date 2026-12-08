from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Boolean, CheckConstraint, Column, Date, DateTime, ForeignKey, Integer, JSON, Numeric, String, Table, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, Created, Identity, Updated

user_roles = Table('user_roles', Base.metadata,
    Column('user_id', ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
    Column('role_id', ForeignKey('roles.id', ondelete='CASCADE'), primary_key=True))
role_permissions = Table('role_permissions', Base.metadata,
    Column('role_id', ForeignKey('roles.id', ondelete='CASCADE'), primary_key=True),
    Column('permission_id', ForeignKey('permissions.id', ondelete='CASCADE'), primary_key=True))


class User(Identity, Created, Updated, Base):
    __tablename__ = 'users'
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    roles: Mapped[list['Role']] = relationship(secondary=user_roles, lazy='selectin')


class Role(Identity, Base):
    __tablename__ = 'roles'
    name: Mapped[str] = mapped_column(String(50), unique=True)
    description: Mapped[str] = mapped_column(String(255), default='')
    permissions: Mapped[list['Permission']] = relationship(secondary=role_permissions, lazy='selectin')


class Permission(Identity, Base):
    __tablename__ = 'permissions'
    permission_key: Mapped[str] = mapped_column(String(100), unique=True)
    description: Mapped[str] = mapped_column(String(255), default='')


class Product(Identity, Created, Updated, Base):
    __tablename__ = 'products'
    __table_args__ = (CheckConstraint('price >= 0', name='price_positive'),
        CheckConstraint('rating >= 0 AND rating <= 5', name='rating_range'),
        CheckConstraint('stock_quantity >= 0', name='stock_positive'))
    name: Mapped[str] = mapped_column(String(200), index=True)
    description: Mapped[str] = mapped_column(Text, default='')
    category: Mapped[str] = mapped_column(String(100), index=True)
    price: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    rating: Mapped[Decimal] = mapped_column(Numeric(3, 2), default=0)
    stock_quantity: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)


class Order(Identity, Created, Base):
    __tablename__ = 'orders'
    __table_args__ = (CheckConstraint('total_amount >= 0', name='amount_positive'),)
    order_number: Mapped[str] = mapped_column(String(80), unique=True)
    customer_name: Mapped[str] = mapped_column(String(120))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    status: Mapped[str] = mapped_column(String(40), index=True)
    payments: Mapped[list['Payment']] = relationship(back_populates='order')


class Payment(Identity, Created, Updated, Base):
    __tablename__ = 'payments'
    __table_args__ = (CheckConstraint('amount >= 0', name='amount_positive'),
        CheckConstraint("status IN ('pending', 'successful', 'failed', 'refunded')", name='valid_status'))
    payment_reference: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    order_id: Mapped[UUID] = mapped_column(ForeignKey('orders.id'), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    status: Mapped[str] = mapped_column(String(40), index=True)
    payment_method: Mapped[str] = mapped_column(String(80))
    failure_reason: Mapped[str | None] = mapped_column(Text)
    order: Mapped[Order] = relationship(back_populates='payments')
    events: Mapped[list['PaymentEvent']] = relationship(back_populates='payment', order_by='PaymentEvent.created_at')


class PaymentEvent(Identity, Created, Base):
    __tablename__ = 'payment_events'
    payment_id: Mapped[UUID] = mapped_column(ForeignKey('payments.id'), index=True)
    event_type: Mapped[str] = mapped_column(String(80))
    event_code: Mapped[str] = mapped_column(String(80))
    message: Mapped[str] = mapped_column(Text)
    payment: Mapped[Payment] = relationship(back_populates='events')


class WorkflowDraft(Identity, Created, Base):
    __tablename__ = 'workflow_drafts'
    __table_args__ = (CheckConstraint("status IN ('validated', 'rejected', 'running', 'completed', 'failed')", name='valid_status'),)
    user_id: Mapped[UUID] = mapped_column(ForeignKey('users.id'), index=True)
    workflow_name: Mapped[str] = mapped_column(String(200))
    original_prompt: Mapped[str | None] = mapped_column(Text)
    intent_json: Mapped[dict] = mapped_column(JSON, default=dict)
    plan_json: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(40), default='validated', index=True)
    requires_confirmation: Mapped[bool] = mapped_column(Boolean, default=False)
    approved_by: Mapped[UUID | None] = mapped_column(ForeignKey('users.id'))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rejected_by: Mapped[UUID | None] = mapped_column(ForeignKey('users.id'))
    rejected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rejection_reason: Mapped[str | None] = mapped_column(String(500))
    runs: Mapped[list['WorkflowRun']] = relationship(back_populates='draft')


class WorkflowRun(Identity, Base):
    __tablename__ = 'workflow_runs'
    __table_args__ = (CheckConstraint("status IN ('running', 'completed', 'failed')", name='valid_status'),)
    draft_id: Mapped[UUID] = mapped_column(ForeignKey('workflow_drafts.id'), unique=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey('users.id'), index=True)
    status: Mapped[str] = mapped_column(String(40), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    error_message: Mapped[str | None] = mapped_column(Text)
    draft: Mapped[WorkflowDraft] = relationship(back_populates='runs', lazy='selectin')
    steps: Mapped[list['WorkflowStep']] = relationship(back_populates='run', order_by='WorkflowStep.step_number', lazy='selectin')

    @property
    def workflow_name(self):
        return self.draft.workflow_name


class WorkflowStep(Identity, Base):
    __tablename__ = 'workflow_steps'
    __table_args__ = (UniqueConstraint('run_id', 'step_number'), UniqueConstraint('run_id', 'step_key', name='uq_workflow_steps_run_id_step_key'),
        CheckConstraint('step_number > 0', name='positive_step'),
        CheckConstraint("status IN ('pending', 'running', 'completed', 'failed', 'skipped')", name='valid_status'))
    run_id: Mapped[UUID] = mapped_column(ForeignKey('workflow_runs.id'), index=True)
    step_number: Mapped[int] = mapped_column(Integer)
    step_key: Mapped[str] = mapped_column(String(80))
    action_name: Mapped[str] = mapped_column(String(100))
    input_json: Mapped[dict] = mapped_column(JSON)
    output_json: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(40))
    error_message: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verification_status: Mapped[str] = mapped_column(String(40), default='pending')
    verification_details: Mapped[dict] = mapped_column(JSON, default=dict)
    run: Mapped[WorkflowRun] = relationship(back_populates='steps')


class GeneratedReport(Identity, Created, Base):
    __tablename__ = 'generated_reports'
    user_id: Mapped[UUID] = mapped_column(ForeignKey('users.id'), index=True)
    report_name: Mapped[str] = mapped_column(String(200))
    report_type: Mapped[str] = mapped_column(String(40))
    file_path: Mapped[str] = mapped_column(Text)
    start_date: Mapped[date | None] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)


class AuditLog(Identity, Created, Base):
    __tablename__ = 'audit_logs'
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey('users.id'), index=True)
    workflow_run_id: Mapped[UUID | None] = mapped_column(ForeignKey('workflow_runs.id'), index=True)
    correlation_id: Mapped[UUID | None] = mapped_column(Uuid, index=True)
    action_name: Mapped[str] = mapped_column(String(100), index=True)
    resource_type: Mapped[str] = mapped_column(String(80))
    resource_id: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(40), index=True)
    before_state: Mapped[dict | None] = mapped_column(JSON)
    after_state: Mapped[dict | None] = mapped_column(JSON)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    actor: Mapped[User | None] = relationship(foreign_keys=[user_id], lazy='selectin')

    @property
    def user_name(self):
        return self.actor.name if self.actor else None
