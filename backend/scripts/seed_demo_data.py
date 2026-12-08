"""Idempotently add synthetic catalog and payment records to a local development DB.

Run from backend/: python -m scripts.seed_demo_data --local-dev
"""

import argparse
from datetime import timedelta
from decimal import Decimal
from ipaddress import ip_interface
from random import Random

from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url

from app.core.config import get_settings
from app.database.base import utcnow
from app.database.session import SessionLocal
from app.models import Order, Payment, PaymentEvent, Product


MARKER = 'WEBINTENTOS_DEMO_V1'
PRODUCT_PREFIX = 'WebIntentOS Demo '
PAYMENT_PREFIX = 'DEMO-PAY-'
ORDER_PREFIX = 'DEMO-ORD-'
LOCAL_HOSTS = {'localhost', '127.0.0.1', '::1'}
LOCAL_DATABASES = {'webintent', 'webintent_dev', 'webintent_local'}
PRODUCT_COUNTS = {'Electronics': 80, 'Furniture': 60, 'Accessories': 60}
PAYMENT_COUNTS = {'successful': 100, 'failed': 30, 'pending': 20}

PRODUCT_TYPES = {
    'Electronics': ('Smartphone', 'Laptop', 'Wireless Headphones', 'Bluetooth Speaker',
                    'Tablet', 'Smart Watch', 'Portable SSD', 'Desktop Monitor'),
    'Furniture': ('Office Chair', 'Writing Desk', 'Bookshelf', 'Coffee Table',
                  'Storage Cabinet', 'Ergonomic Stool'),
    'Accessories': ('USB-C Hub', 'Laptop Sleeve', 'Wireless Mouse', 'Desk Organizer',
                    'Travel Adapter', 'Mechanical Keyboard'),
}
BRANDS = ('Aster', 'Meridian', 'Solis', 'Vector', 'Crest', 'Nova', 'Harbor', 'Atlas', 'Orbit', 'Pinnacle')
FAILURES = (
    ('INSUFFICIENT_FUNDS', 'Issuer declined the payment because available funds were insufficient.'),
    ('EXPIRED_CARD', 'The card expired before authorization could complete.'),
    ('ISSUER_DECLINED', 'The issuing bank declined authorization.'),
    ('NETWORK_TIMEOUT', 'The payment gateway timed out before confirmation.'),
    ('INVALID_CVV', 'Card verification failed during authorization.'),
)
CUSTOMERS = ('Aarav Shah', 'Maya Kapoor', 'Riya Mehta', 'Dev Patel', 'Anika Rao',
             'Ishaan Verma', 'Sara Khan', 'Nikhil Das', 'Tara Sen', 'Kabir Nair')
METHODS = ('card', 'upi', 'net_banking', 'wallet')


def assert_local_dev_url(database_url: str) -> tuple[str, str]:
    """Fail closed for remote hosts and unknown database names, without printing secrets."""
    url = make_url(database_url)
    host = (url.host or '').lower()
    database = (url.database or '').lower()
    if (not url.drivername.startswith('postgresql') or host not in LOCAL_HOSTS
            or database not in LOCAL_DATABASES or url.query):
        raise RuntimeError('Demo seeding requires a loopback PostgreSQL host and a recognized local development database name')
    return host, database


def assert_local_server(db, database: str):
    address = db.scalar(text('SELECT inet_server_addr()::text'))
    connected_database = db.scalar(text('SELECT current_database()'))
    if not address or not ip_interface(address).ip.is_loopback or connected_database != database:
        raise RuntimeError('Connected PostgreSQL server is not the expected loopback development database')


def product_spec(category: str, index: int) -> dict:
    types = PRODUCT_TYPES[category]
    brand = BRANDS[index % len(BRANDS)]
    kind = types[index // len(BRANDS)]
    name = f'{PRODUCT_PREFIX}{brand} {kind} {index + 1:03d}'
    base, multiplier, span = {
        'Electronics': (Decimal('24.99'), Decimal('83.17'), Decimal('2100')),
        'Furniture': (Decimal('49.00'), Decimal('127.43'), Decimal('1800')),
        'Accessories': (Decimal('7.50'), Decimal('24.37'), Decimal('500')),
    }[category]
    return {
        'name': name, 'category': category,
        'description': f'{MARKER} Synthetic {brand} {kind.lower()} for catalog and workflow demonstrations.',
        'price': (base + (index * multiplier) % span).quantize(Decimal('0.01')),
        'rating': (Decimal('3.0') + Decimal((index * 7) % 20) / 10).quantize(Decimal('0.01')),
        'stock_quantity': 0 if index % 9 == 0 else 1 + (index * 13) % 120,
        'is_active': index % 17 != 0,
    }


def payment_statuses() -> list[str]:
    statuses = [status for status, count in PAYMENT_COUNTS.items() for _ in range(count)]
    Random(20261204).shuffle(statuses)
    if statuses[0] != 'failed':
        failed = statuses.index('failed')
        statuses[0], statuses[failed] = statuses[failed], statuses[0]
    return statuses


def payment_spec(index: int, status: str, clock) -> tuple[dict, dict]:
    number = index + 1
    amount = (Decimal('19.99') + Decimal((number * 3719) % 380000) / 100).quantize(Decimal('0.01'))
    created_at = clock - timedelta(days=1 + index % 80, hours=index % 18, minutes=(index * 7) % 60)
    failure = FAILURES[index % len(FAILURES)] if status == 'failed' else None
    order = {
        'order_number': f'{ORDER_PREFIX}{number:04d}',
        'customer_name': f'Demo {CUSTOMERS[index % len(CUSTOMERS)]}',
        'total_amount': amount,
        'status': 'paid' if status == 'successful' else 'payment_failed' if status == 'failed' else 'awaiting_payment',
        'created_at': created_at,
    }
    payment = {
        'payment_reference': f'{PAYMENT_PREFIX}{number:04d}', 'amount': amount,
        'status': status, 'payment_method': METHODS[index % len(METHODS)],
        'failure_reason': failure[1] if failure else None,
        'created_at': created_at, 'updated_at': created_at + timedelta(seconds=30),
    }
    return order, payment


def event_specs(payment: Payment, index: int) -> list[dict]:
    initial = {
        'event_type': 'initiated', 'event_code': 'PAYMENT_CREATED',
        'message': 'Synthetic payment request created for demo testing.',
        'created_at': payment.created_at,
    }
    if payment.status == 'failed':
        code, reason = FAILURES[index % len(FAILURES)]
        final = {'event_type': 'failed', 'event_code': code, 'message': reason}
    elif payment.status == 'successful':
        final = {'event_type': 'successful', 'event_code': 'CAPTURED',
                 'message': 'Synthetic payment authorization and capture completed.'}
    else:
        final = {'event_type': 'pending', 'event_code': 'AWAITING_CONFIRMATION',
                 'message': 'Synthetic payment is awaiting confirmation.'}
    final['created_at'] = payment.created_at + timedelta(seconds=30)
    return [initial, final]


def seed_demo_data(db) -> dict:
    """Insert missing deterministic records. Caller owns the transaction."""
    summary = {'products_inserted': 0, 'products_skipped': 0,
               'orders_inserted': 0, 'orders_skipped': 0,
               'payments_inserted': 0, 'payments_skipped': 0,
               'events_inserted': 0, 'events_skipped': 0}
    product_specs = [product_spec(category, i) for category, count in PRODUCT_COUNTS.items()
                     for i in range(count)]
    names = [spec['name'] for spec in product_specs]
    existing_products = {p.name: p for p in db.scalars(select(Product).where(Product.name.in_(names))).all()}
    for spec in product_specs:
        existing = existing_products.get(spec['name'])
        if existing:
            if MARKER not in existing.description or existing.category != spec['category']:
                raise RuntimeError('A demo product name conflicts with an existing record or its category changed')
            summary['products_skipped'] += 1
        else:
            db.add(Product(**spec))
            summary['products_inserted'] += 1

    statuses = payment_statuses()
    references = [f'{PAYMENT_PREFIX}{index + 1:04d}' for index in range(150)]
    order_numbers = [f'{ORDER_PREFIX}{index + 1:04d}' for index in range(150)]
    existing_payments = {p.payment_reference: p for p in db.scalars(
        select(Payment).where(Payment.payment_reference.in_(references))).all()}
    existing_orders = {o.order_number: o for o in db.scalars(
        select(Order).where(Order.order_number.in_(order_numbers))).all()}
    clock = utcnow()
    for index, status in enumerate(statuses):
        order_values, payment_values = payment_spec(index, status, clock)
        order = existing_orders.get(order_values['order_number'])
        if order:
            if (order.customer_name != order_values['customer_name']
                    or order.total_amount != order_values['total_amount']):
                raise RuntimeError('A demo order number conflicts with an existing record')
            summary['orders_skipped'] += 1
        else:
            order = Order(**order_values)
            db.add(order)
            db.flush()
            summary['orders_inserted'] += 1
        payment = existing_payments.get(payment_values['payment_reference'])
        if payment:
            if (payment.order_id != order.id or payment.status != status
                    or payment.amount != payment_values['amount']):
                raise RuntimeError('A demo payment reference conflicts with an order or status')
            summary['payments_skipped'] += 1
        else:
            payment = Payment(order_id=order.id, **payment_values)
            db.add(payment)
            db.flush()
            summary['payments_inserted'] += 1
        existing_codes = {e.event_code for e in db.scalars(select(PaymentEvent).where(
            PaymentEvent.payment_id == payment.id)).all()}
        for event in event_specs(payment, index):
            if event['event_code'] in existing_codes:
                summary['events_skipped'] += 1
            else:
                db.add(PaymentEvent(payment_id=payment.id, **event))
                summary['events_inserted'] += 1
    db.flush()
    verify_demo_data(db)
    return summary


def verify_demo_data(db) -> dict:
    """Check distribution, links, and event history without modifying records."""
    products = dict(db.execute(select(Product.category, func.count(Product.id)).where(
        Product.name.like(f'{PRODUCT_PREFIX}%')).group_by(Product.category)).all())
    payments = dict(db.execute(select(Payment.status, func.count(Payment.id)).where(
        Payment.payment_reference.like(f'{PAYMENT_PREFIX}%')).group_by(Payment.status)).all())
    if products != PRODUCT_COUNTS or payments != PAYMENT_COUNTS:
        raise RuntimeError('Demo record distribution does not match the requested counts')
    linked = db.scalar(select(func.count(Payment.id)).join(Order, Payment.order_id == Order.id).where(
        Payment.payment_reference.like(f'{PAYMENT_PREFIX}%'),
        Order.order_number.like(f'{ORDER_PREFIX}%')))
    if linked != 150:
        raise RuntimeError('One or more demo payments have no matching demo order')
    event_counts = dict(db.execute(select(Payment.payment_reference, func.count(PaymentEvent.id))
        .join(PaymentEvent, PaymentEvent.payment_id == Payment.id)
        .where(Payment.payment_reference.like(f'{PAYMENT_PREFIX}%'))
        .group_by(Payment.payment_reference)).all())
    if len(event_counts) != 150 or any(count < 2 for count in event_counts.values()):
        raise RuntimeError('One or more demo payments lack event history')
    failed_with_context = db.scalar(select(func.count(Payment.id)).where(
        Payment.payment_reference.like(f'{PAYMENT_PREFIX}%'), Payment.status == 'failed',
        Payment.failure_reason.is_not(None)))
    if failed_with_context != 30:
        raise RuntimeError('One or more failed demo payments lack a failure reason')
    return {'products': products, 'payments': payments, 'linked_orders': linked,
            'payments_with_events': len(event_counts)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--local-dev', action='store_true', help='Acknowledge the configured loopback development DB')
    parser.add_argument('--check', action='store_true', help='Verify an existing demo dataset without writing')
    args = parser.parse_args()
    if not args.local_dev:
        parser.error('Pass --local-dev to confirm this is your local development database')
    host, database = assert_local_dev_url(get_settings().database_url)
    print(f'Target verified: PostgreSQL {host}, database {database} (credentials omitted)')
    if args.check:
        with SessionLocal() as db:
            assert_local_server(db, database)
            print(verify_demo_data(db))
        return
    with SessionLocal.begin() as db:
        assert_local_server(db, database)
        # Serialize two concurrent invocations of this seed on the same database.
        db.execute(text('SELECT pg_advisory_xact_lock(982164271)'))
        summary = seed_demo_data(db)
    print('Inserted/skipped:', summary)
    with SessionLocal() as db:
        print('Verified:', verify_demo_data(db))


if __name__ == '__main__':
    main()
