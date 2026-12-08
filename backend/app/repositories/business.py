from datetime import datetime, time, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select

from app.models import Payment, Product


def get_or_404(db, model, identity):
    item = db.get(model, identity)
    if item is None:
        raise HTTPException(404, 'Resource not found')
    return item


def date_conditions(column, start=None, end=None):
    conditions = []
    if start:
        conditions.append(column >= datetime.combine(start, time.min, timezone.utc))
    if end:
        conditions.append(column < datetime.combine(end + timedelta(days=1), time.min, timezone.utc))
    return conditions


def paginate(db, query, params):
    total = db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    items = db.scalars(query.offset((params.page - 1) * params.page_size).limit(params.page_size)).all()
    return dict(items=items, total=total, page=params.page, page_size=params.page_size)


def products(db, p):
    q = select(Product).where(Product.is_active == p.is_active)
    if p.search:
        q = q.where(Product.name.icontains(p.search, autoescape=True))
    if p.category:
        q = q.where(Product.category == p.category)
    if p.min_price is not None:
        q = q.where(Product.price >= p.min_price)
    if p.max_price is not None:
        q = q.where(Product.price <= p.max_price)
    if p.in_stock is not None:
        q = q.where(Product.stock_quantity > 0 if p.in_stock else Product.stock_quantity == 0)
    column = getattr(Product, p.sort_by)  # sort_by is a Pydantic Literal allowlist
    return paginate(db, q.order_by(column.desc() if p.sort_order == 'desc' else column.asc(), Product.id), p)


def product_categories(db):
    """Return exact category values present in the catalog, including archived products."""
    query = (select(Product.category)
             .where(func.trim(Product.category) != '')
             .distinct()
             .order_by(Product.category))
    return list(db.scalars(query).all())


def payments(db, p):
    q = select(Payment).where(*date_conditions(Payment.created_at, p.start_date, p.end_date))
    if p.status:
        q = q.where(Payment.status == p.status)
    if p.search:
        q = q.where(Payment.payment_reference.icontains(p.search, autoescape=True))
    if p.min_amount is not None:
        q = q.where(Payment.amount >= p.min_amount)
    if p.max_amount is not None:
        q = q.where(Payment.amount <= p.max_amount)
    column = getattr(Payment, p.sort_by)
    return paginate(db, q.order_by(column.desc() if p.sort_order == 'desc' else column.asc(), Payment.id), p)
