from pydantic import BaseModel
from fastapi.encoders import jsonable_encoder
from decimal import Decimal
from uuid import UUID
from fastapi import HTTPException
from sqlalchemy import select

from app.core.config import get_settings
from app.models import GeneratedReport, Payment, Product


class ResultVerifier:
    """Boundary for future domain postcondition checks; ensures persistable output now."""

    def verify(self, data):
        if isinstance(data, BaseModel):
            data = data.model_dump(mode='json')
        encoded = jsonable_encoder(data, custom_encoder={Decimal: str})
        if not isinstance(encoded, (dict, list)):
            raise ValueError('Action handlers must return an object or list')
        return encoded

    def verify_postcondition(self, db, action_name, inputs, output, user):
        """Check observable domain state, independently of serialization."""
        if action_name == 'products.update':
            product = db.get(Product, UUID(str(inputs['product_id'])))
            if product is None:
                raise HTTPException(409, 'Product verification failed: record missing')
            db.refresh(product)
            for key, expected in inputs['changes'].items():
                actual = getattr(product, key)
                equal = (Decimal(str(actual)) == Decimal(str(expected))
                         if key in {'price', 'rating'} else actual == expected)
                if not equal or str(output.get('id')) != str(product.id):
                    raise HTTPException(409, 'Product verification failed: stored values differ')
            return 'verified', {'resource_type': 'product', 'resource_id': str(product.id),
                                'checked_fields': list(inputs['changes'])}
        if action_name == 'reports.generate_excel':
            report = db.get(GeneratedReport, UUID(str(output.get('id'))))
            if report is None or report.user_id != user.id:
                raise HTTPException(409, 'Report verification failed: metadata missing')
            root = get_settings().storage_dir.resolve()
            path = (root / report.file_path).resolve()
            if not path.is_relative_to(root) or path.suffix != '.xlsx' or not path.is_file():
                raise HTTPException(409, 'Report verification failed: file unavailable')
            return 'verified', {'resource_type': 'report', 'resource_id': str(report.id)}
        if action_name == 'products.get_details':
            product = db.get(Product, UUID(str(inputs['product_id'])))
            if product is None or str(output.get('id')) != str(product.id):
                raise HTTPException(409, 'Product result verification failed')
            return 'verified', {'resource_type': 'product', 'resource_id': str(product.id)}
        if action_name == 'products.select_cheapest':
            ids = [UUID(str(identity)) for identity in inputs['product_ids']]
            products = [db.get(Product, identity) for identity in ids]
            if any(product is None for product in products):
                raise HTTPException(409, 'Product selection verification failed')
            expected = [str(product.id) for product in sorted(products, key=lambda item: (item.price, str(item.id)))]
            if output.get('product_ids') != expected:
                raise HTTPException(409, 'Product selection verification failed')
            return 'verified', {'resource_type': 'product_selection', 'resource_ids': expected}
        if action_name == 'products.compare':
            returned = output.get('products')
            if not isinstance(returned, list) or len(returned) != len(inputs['product_ids']):
                raise HTTPException(409, 'Product comparison verification failed')
            for identity, item in zip(inputs['product_ids'], returned):
                product = db.get(Product, UUID(str(identity)))
                if (product is None or not isinstance(item, dict) or str(item.get('id')) != str(product.id)
                        or Decimal(str(item.get('price'))) != product.price
                        or Decimal(str(item.get('rating'))) != product.rating
                        or item.get('stock_quantity') != product.stock_quantity):
                    raise HTTPException(409, 'Product comparison verification failed')
            return 'verified', {'resource_type': 'product_comparison', 'resource_ids': [str(i) for i in inputs['product_ids']]}
        if action_name in {'payments.get_details', 'payments.get_failure_context'}:
            payment = db.scalar(select(Payment).where(Payment.payment_reference == inputs['payment_reference']))
            if payment is None or output.get('payment_reference') != payment.payment_reference:
                raise HTTPException(409, 'Payment result verification failed')
            return 'verified', {'resource_type': 'payment', 'resource_id': str(payment.id)}
        return 'unavailable', {'reason': 'No independent domain postcondition is defined for this action'}
