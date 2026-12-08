from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, create_model, field_validator

from app.schemas.common import PlanStep, Schema


class IntentFilters(Schema):
    search: str | None = Field(default=None, max_length=200)
    category: str | None = Field(default=None, max_length=100)
    min_price: Decimal | None = Field(default=None, ge=0)
    max_price: Decimal | None = Field(default=None, ge=0)
    in_stock: bool | None = None
    is_active: bool | None = None
    status: Literal['pending', 'successful', 'failed', 'refunded'] | None = None
    min_amount: Decimal | None = Field(default=None, ge=0)
    max_amount: Decimal | None = Field(default=None, ge=0)
    start_date: date | None = None
    end_date: date | None = None
    page: int | None = Field(default=None, ge=1)
    page_size: int | None = Field(default=None, ge=1, le=100)


class Sorting(Schema):
    sort_by: Literal['name', 'price', 'rating', 'stock_quantity', 'created_at', 'amount', 'payment_reference', 'status'] | None = None
    sort_order: Literal['asc', 'desc'] | None = None


class HistoryMessage(Schema):
    role: Literal['user', 'assistant']
    content: str = Field(min_length=1, max_length=2000)


class ApplicationContext(Schema):
    current_route: Literal['/products', '/payments', '/reports', '/dashboard', '/workflows'] | None = None
    selected_product_ids: list[UUID] = Field(default_factory=list, max_length=10)
    selected_payment_id: UUID | None = None
    selected_payment_reference: str | None = Field(default=None, min_length=1, max_length=80)
    active_filters: IntentFilters = Field(default_factory=IntentFilters)
    current_sorting: Sorting = Field(default_factory=Sorting)
    timezone: str = Field(default='Asia/Kolkata', max_length=100)
    conversation_history: list[HistoryMessage] = Field(default_factory=list, max_length=6)

    @field_validator('timezone')
    @classmethod
    def valid_timezone(cls, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError('Use a valid IANA timezone') from None
        return value


class IntentRequest(Schema):
    message: str = Field(min_length=1, max_length=4000)
    context: ApplicationContext = Field(default_factory=ApplicationContext)


class EntityReferences(Schema):
    product_references: list[str] = Field(default_factory=list, max_length=10)
    payment_reference: str | None = Field(default=None, max_length=80)
    use_selection: bool = False

    @field_validator('product_references')
    @classmethod
    def bounded_references(cls, values):
        if any(not value.strip() or len(value) > 200 for value in values):
            raise ValueError('Invalid product reference')
        return values


class DateSelection(Schema):
    expression: Literal['today', 'yesterday', 'this week', 'last week', 'this month', 'last month'] | None = None
    start_date: date | None = None
    end_date: date | None = None
    basis: Literal['utc_calendar', 'local_time'] = 'utc_calendar'


class ProductUpdateValues(Schema):
    # Intent values stay permissive so the existing ProductPatch can return a
    # useful field validation error instead of a generic provider failure.
    name: str | None = None
    description: str | None = None
    category: str | None = None
    price: Decimal | str | None = None
    rating: Decimal | str | None = None
    stock_quantity: int | str | None = None
    is_active: bool | str | None = None


class StructuredIntent(Schema):
    intent_name: Literal[
        'search_products', 'get_product_details', 'compare_products', 'check_product_availability', 'update_product',
        'search_payments', 'get_payment_details', 'investigate_payment_failure', 'get_payment_timeline',
        'get_sales_data', 'calculate_revenue', 'generate_sales_report', 'clarification',
    ]
    entity_type: Literal['product', 'payment', 'report', 'unknown']
    entities: EntityReferences = Field(default_factory=EntityReferences)
    requested_operations: list[str] = Field(default_factory=list, max_length=12)
    product_updates: ProductUpdateValues = Field(default_factory=ProductUpdateValues)
    filters: IntentFilters = Field(default_factory=IntentFilters)
    sorting: Sorting = Field(default_factory=Sorting)
    dates: DateSelection = Field(default_factory=DateSelection)
    use_active_filters: bool = False
    requires_previous_result: bool = False
    expected_output: Literal['products', 'product_details', 'comparison', 'availability', 'updated_product', 'payments',
                             'payment_details', 'payment_investigation', 'timeline', 'sales_data', 'revenue', 'excel', 'clarification']
    requires_clarification: bool = False
    clarification_question: str | None = Field(default=None, min_length=1, max_length=500)

    @classmethod
    def model_json_schema(cls, **kwargs):
        schema = super().model_json_schema(**kwargs)

        def remove_defaults(value):
            # Some compatible strict JSON-schema endpoints reject the default keyword.
            if isinstance(value, dict):
                value.pop('default', None)
                for nested in value.values():
                    remove_defaults(nested)
            elif isinstance(value, list):
                for nested in value:
                    remove_defaults(nested)

        remove_defaults(schema)
        return schema


def intent_response_model(action_names: list[str]):
    """Constrain model-selected action names using the live registry, not a second registry."""
    names = Literal[tuple(action_names)]
    return create_model('RegistryIntent', __base__=StructuredIntent,
                        requested_operations=(list[names], Field(max_length=12)))


class WorkflowPreview(Schema):
    draft_id: UUID
    workflow_name: str
    requires_confirmation: bool
    steps: list[PlanStep]


class ReadyResponse(Schema):
    status: Literal['ready'] = 'ready'
    intent: StructuredIntent
    workflow: WorkflowPreview
    message: str = 'Your workflow is ready for review.'
    date_semantics: str | None = None


class ClarificationResponse(Schema):
    status: Literal['needs_clarification'] = 'needs_clarification'
    question: str
