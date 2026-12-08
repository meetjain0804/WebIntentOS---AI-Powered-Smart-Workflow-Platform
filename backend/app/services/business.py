from app.models import Payment, Product
from app.repositories.business import get_or_404
from app.schemas.common import EventOut, ProductOut
from app.services.audit.service import record


def create_product(db, user, data):
    product = Product(**data.model_dump())
    db.add(product)
    db.flush()
    record(db, user, 'products.create', 'product', product.id, after=ProductOut.model_validate(product).model_dump(mode='json'))
    return product


def update_product(db, user, identity, data, *, expected_updated_at=None, run_id=None):
    if expected_updated_at is None:
        product = get_or_404(db, Product, identity)
    else:
        product = db.scalar(select(Product).where(Product.id == identity).with_for_update())
        if product is None:
            raise HTTPException(404, 'Product not found')
        current = product.updated_at.replace(tzinfo=timezone.utc) if product.updated_at.tzinfo is None else product.updated_at.astimezone(timezone.utc)
        expected = expected_updated_at.astimezone(timezone.utc)
        if current != expected:
            raise HTTPException(409, 'Product changed after the workflow was planned. Create a new plan to review current values.')
    before = ProductOut.model_validate(product).model_dump(mode='json')
    changes = data.model_dump(exclude_unset=True)
    if expected_updated_at is not None and all(getattr(product, key) == value for key, value in changes.items()):
        raise HTTPException(409, 'The proposed product changes are already applied.')
    for key, value in changes.items():
        setattr(product, key, value)
    db.flush()
    db.refresh(product)
    record(db, user, 'products.update', 'product', product.id, before=before,
           after=ProductOut.model_validate(product).model_dump(mode='json'), run_id=run_id,
           details={'changed_fields': list(changes)})
    return product


def delete_product(db, user, identity):
    product = get_or_404(db, Product, identity)
    before = ProductOut.model_validate(product).model_dump(mode='json')
    product.is_active = False
    db.flush()
    record(db, user, 'products.delete', 'product', product.id, before=before, after=ProductOut.model_validate(product).model_dump(mode='json'))
    return product


def failure_context(db, identity):
    payment = get_or_404(db, Payment, identity)
    return dict(payment_id=payment.id, payment_reference=payment.payment_reference, status=payment.status,
                failure_reason=payment.failure_reason, events=[EventOut.model_validate(e) for e in payment.events])
from datetime import timezone

from fastapi import HTTPException
from sqlalchemy import select

