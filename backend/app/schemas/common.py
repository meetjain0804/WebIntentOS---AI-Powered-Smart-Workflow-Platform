from datetime import date, datetime
from decimal import Decimal
from typing import Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra='forbid', str_strip_whitespace=True)


class Register(Schema):
    model_config = ConfigDict(str_strip_whitespace=False)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)

    @field_validator('password')
    @classmethod
    def strong_password(cls, value):
        if not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
            raise ValueError('Password must contain letters and numbers')
        return value


class Login(Schema):
    model_config = ConfigDict(str_strip_whitespace=False)
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(Schema):
    id: UUID
    name: str
    email: str
    is_active: bool
    roles: list[str]
    permissions: list[str]


class TokenOut(Schema):
    access_token: str
    token_type: str = 'bearer'
    expires_in: int
    expires_at: datetime


class ProductCreate(Schema):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default='', max_length=10000)
    category: str = Field(min_length=1, max_length=100)
    price: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    rating: Decimal = Field(default=Decimal('0'), ge=0, le=5, decimal_places=2)
    stock_quantity: int = Field(default=0, ge=0, le=2147483647)
    is_active: bool = True


class ProductPatch(Schema):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    rating: Decimal | None = Field(default=None, ge=0, le=5, decimal_places=2)
    stock_quantity: int | None = Field(default=None, ge=0, le=2147483647)
    is_active: bool | None = None

    @model_validator(mode='after')
    def non_null(self):
        if any(getattr(self, key) is None for key in self.model_fields_set):
            raise ValueError('Explicit null values are not allowed')
        return self


class ProductOut(ProductCreate):
    id: UUID
    created_at: datetime
    updated_at: datetime


class Pagination(Schema):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)


class ProductSearch(Pagination):
    search: str | None = Field(default=None, max_length=200)
    category: str | None = Field(default=None, max_length=100)
    min_price: Decimal | None = Field(default=None, ge=0)
    max_price: Decimal | None = Field(default=None, ge=0)
    in_stock: bool | None = None
    is_active: bool = True
    sort_by: Literal['name', 'price', 'rating', 'stock_quantity', 'created_at'] = 'name'
    sort_order: Literal['asc', 'desc'] = 'asc'

    @model_validator(mode='after')
    def range_valid(self):
        if self.min_price is not None and self.max_price is not None and self.min_price > self.max_price:
            raise ValueError('min_price exceeds max_price')
        return self


class DateRange(Schema):
    start_date: date
    end_date: date

    @model_validator(mode='after')
    def valid_dates(self):
        if self.start_date > self.end_date or self.end_date == date.max:
            raise ValueError('Invalid date range')
        return self


class PaymentSearch(Pagination):
    status: Literal['pending', 'successful', 'failed', 'refunded'] | None = None
    start_date: date | None = None
    end_date: date | None = None
    min_amount: Decimal | None = Field(default=None, ge=0)
    max_amount: Decimal | None = Field(default=None, ge=0)
    search: str | None = Field(default=None, max_length=80)
    sort_by: Literal['amount', 'created_at', 'payment_reference', 'status'] = 'created_at'
    sort_order: Literal['asc', 'desc'] = 'desc'

    @model_validator(mode='after')
    def valid_range(self):
        if self.start_date and self.end_date and self.start_date > self.end_date:
            raise ValueError('start_date exceeds end_date')
        if self.end_date == date.max:
            raise ValueError('end_date is out of range')
        if self.min_amount is not None and self.max_amount is not None and self.min_amount > self.max_amount:
            raise ValueError('min_amount exceeds max_amount')
        return self


class PaymentOut(Schema):
    id: UUID
    payment_reference: str
    order_id: UUID
    amount: Decimal
    status: str
    payment_method: str
    failure_reason: str | None
    created_at: datetime
    updated_at: datetime


class EventOut(Schema):
    id: UUID
    payment_id: UUID
    event_type: str
    event_code: str
    message: str
    created_at: datetime


class FailureContext(Schema):
    payment_id: UUID
    payment_reference: str
    status: str
    failure_reason: str | None
    events: list[EventOut]


class SalesSummary(Schema):
    total_revenue: Decimal
    total_orders: int
    successful_payments: int
    failed_payments: int
    average_order_value: Decimal


class SalesTrendPoint(Schema):
    date: date
    revenue: Decimal
    orders: int
    successful_payments: int
    failed_payments: int


class ReportOut(Schema):
    id: UUID
    user_id: UUID
    report_name: str
    report_type: str
    created_at: datetime
    start_date: date | None = None
    end_date: date | None = None


class ReportHistoryOut(ReportOut):
    created_by: str


T = TypeVar('T')


class Page(Schema, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class StepInputReference(Schema):
    source_step: str = Field(pattern=r'^[a-zA-Z][a-zA-Z0-9_-]{0,79}$')
    field: Literal['first_payment_reference', 'cheapest_product_ids', 'selected_product_ids']


class PlanStep(Schema):
    key: str = Field(pattern=r'^[a-zA-Z][a-zA-Z0-9_-]{0,79}$')
    action_name: str = Field(max_length=100)
    inputs: dict = Field(default_factory=dict)
    input_refs: dict[str, StepInputReference] = Field(default_factory=dict)
    depends_on: list[str] = Field(default_factory=list, max_length=50)


class Plan(Schema):
    steps: list[PlanStep] = Field(min_length=1, max_length=50)


class DraftCreate(Schema):
    workflow_name: str = Field(min_length=1, max_length=200)
    original_prompt: str | None = Field(default=None, max_length=10000)
    intent_json: dict = Field(default_factory=dict)
    plan: Plan


class DraftOut(Schema):
    id: UUID
    user_id: UUID
    workflow_name: str
    original_prompt: str | None
    intent_json: dict
    plan_json: dict
    status: str
    requires_confirmation: bool
    approved_by: UUID | None
    approved_at: datetime | None
    rejected_by: UUID | None
    rejected_at: datetime | None
    rejection_reason: str | None
    created_at: datetime


class StepOut(Schema):
    id: UUID
    step_number: int
    step_key: str
    action_name: str
    input_json: dict
    output_json: dict | None
    status: str
    error_message: str | None
    started_at: datetime | None
    completed_at: datetime | None
    verification_status: str
    verification_details: dict


class RunOut(Schema):
    id: UUID
    draft_id: UUID
    workflow_name: str
    user_id: UUID
    status: str
    started_at: datetime
    completed_at: datetime | None
    error_message: str | None
    steps: list[StepOut]


class Approval(Schema):
    approved: Literal[True]


class Rejection(Schema):
    reason: str = Field(min_length=3, max_length=500)


class RecoveryEligibility(Schema):
    eligible: bool
    reason: str


class ProductMetrics(Schema):
    total: int
    active: int
    inactive: int
    in_stock: int
    out_of_stock: int


class PaymentMetrics(Schema):
    total: int
    successful: int
    failed: int
    pending: int
    refunded: int
    total_amount: Decimal
    successful_amount: Decimal


class WorkflowMetrics(Schema):
    total_runs: int
    failed_runs: int
    completed_runs: int
    running_runs: int
    pending_approvals: int


class RecentPaymentFailure(Schema):
    id: UUID
    payment_reference: str
    amount: Decimal
    created_at: datetime


class RecentWorkflowRun(Schema):
    id: UUID
    draft_id: UUID
    workflow_name: str
    status: str
    started_at: datetime


class RecentReport(Schema):
    id: UUID
    report_name: str
    created_at: datetime
    created_by: str


class PendingApproval(Schema):
    id: UUID
    workflow_name: str
    created_at: datetime


class DashboardSummary(Schema):
    products: ProductMetrics | None
    payments: PaymentMetrics | None
    workflows: WorkflowMetrics | None
    recent_payment_failures: list[RecentPaymentFailure]
    recent_runs: list[RecentWorkflowRun]
    recent_reports: list[RecentReport]
    pending_drafts: list[PendingApproval]


class AuditOut(Schema):
    id: UUID
    user_id: UUID | None
    user_name: str | None
    workflow_run_id: UUID | None
    correlation_id: UUID | None
    action_name: str
    resource_type: str
    resource_id: str | None
    status: str
    before_state: dict | None
    after_state: dict | None
    details: dict
    created_at: datetime
