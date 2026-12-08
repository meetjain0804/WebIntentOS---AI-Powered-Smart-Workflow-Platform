from uuid import UUID

from fastapi import HTTPException
from datetime import datetime

from pydantic import Field, model_validator
from sqlalchemy import select

from app.models import Payment, Product
from app.repositories.business import get_or_404, payments, products
from app.schemas.common import DateRange, EventOut, Page, PaymentOut, PaymentSearch, ProductOut, ProductPatch, ProductSearch, Schema
from app.services.actions.registry import Action, registry
from app.services.business import failure_context, update_product
from app.services.reports.service import export, summary


class ProductId(Schema):
    product_id: UUID


class ProductIds(Schema):
    product_ids: list[UUID] = Field(min_length=2, max_length=10)


class TwoProductIds(Schema):
    product_ids: list[UUID] = Field(min_length=2, max_length=2)

    @model_validator(mode='after')
    def distinct(self):
        if len(set(self.product_ids)) != 2:
            raise ValueError('Two distinct products are required')
        return self


class ProductUpdateInput(Schema):
    product_id: UUID
    changes: ProductPatch
    expected_updated_at: datetime

    @model_validator(mode='after')
    def changes_required(self):
        if not self.changes.model_fields_set:
            raise ValueError('At least one product field must change')
        if self.expected_updated_at.tzinfo is None:
            raise ValueError('expected_updated_at must include a timezone')
        return self


class PaymentReference(Schema):
    payment_reference: str = Field(min_length=1, max_length=80)


def payment_by_reference(ctx, inputs):
    payment = ctx.db.scalar(select(Payment).where(Payment.payment_reference == inputs.payment_reference))
    if payment is None:
        raise HTTPException(404, 'Payment not found')
    return payment


def availability(ctx, inputs):
    product = get_or_404(ctx.db, Product, inputs.product_id)
    return {'product_id': product.id, 'is_active': product.is_active, 'stock_quantity': product.stock_quantity,
            'available': product.is_active and product.stock_quantity > 0}


def select_cheapest(ctx, inputs):
    """Confirm the mapped IDs exist and choose by numeric database price."""
    selected = [get_or_404(ctx.db, Product, identity) for identity in inputs.product_ids]
    selected.sort(key=lambda product: (product.price, str(product.id)))
    return {'product_ids': [str(product.id) for product in selected]}


def register_builtins():
    definitions = [
        ('products.search', 'Search and filter products', ProductSearch, 'products.view', lambda c, i: Page[ProductOut].model_validate(products(c.db, i))),
        ('products.select_cheapest', 'Select two lowest-priced products from a prior search', TwoProductIds, 'products.view', select_cheapest),
        ('products.get_details', 'Get one product', ProductId, 'products.view', lambda c, i: ProductOut.model_validate(get_or_404(c.db, Product, i.product_id))),
        ('products.compare', 'Compare two to ten products', ProductIds, 'products.view', lambda c, i: {'products': [ProductOut.model_validate(get_or_404(c.db, Product, identity)) for identity in i.product_ids]}),
        ('products.check_availability', 'Check stock and active status', ProductId, 'products.view', availability),
        ('products.update', 'Update selected product fields after explicit approval', ProductUpdateInput, 'products.update',
         lambda c, i: ProductOut.model_validate(update_product(c.db, c.user, i.product_id, i.changes,
             expected_updated_at=i.expected_updated_at, run_id=c.run_id))),
        ('payments.search', 'Search and filter payments', PaymentSearch, 'payments.view', lambda c, i: Page[PaymentOut].model_validate(payments(c.db, i))),
        ('payments.get_details', 'Get payment by reference', PaymentReference, 'payments.view', lambda c, i: PaymentOut.model_validate(payment_by_reference(c, i))),
        ('payments.get_timeline', 'Get chronological payment events', PaymentReference, 'payments.investigate', lambda c, i: {'events': [EventOut.model_validate(e) for e in payment_by_reference(c, i).events]}),
        ('payments.get_failure_context', 'Investigate payment failure and event history', PaymentReference, 'payments.investigate', lambda c, i: failure_context(c.db, payment_by_reference(c, i).id)),
        ('reports.get_sales_data', 'Aggregate sales within inclusive UTC dates', DateRange, 'reports.view', lambda c, i: summary(c.db, i)),
        ('reports.calculate_revenue', 'Sum successful payment revenue', DateRange, 'reports.view', lambda c, i: {'total_revenue': summary(c.db, i).total_revenue}),
        ('reports.generate_excel', 'Create a persisted Excel sales report', DateRange, 'reports.generate', lambda c, i: export(c.db, c.user, i, c.run_id)),
    ]
    for name, description, model, permission, handler in definitions:
        writes = name in {'reports.generate_excel', 'products.update'}
        registry.register(Action(name, description, model, permission, 'high' if name == 'products.update' else 'medium' if writes else 'low',
                                 writes, not writes, handler))
