"""Idempotent seed CLI. Schema creation is exclusively managed by Alembic."""
import argparse
from datetime import timedelta
from decimal import Decimal

from pydantic import EmailStr, TypeAdapter
from sqlalchemy import select

from app.core.config import get_settings
from app.core.permissions import PERMISSIONS, ROLE_PERMISSIONS
from app.core.security import hash_password
from app.database.base import utcnow
from app.database.session import SessionLocal
from app.models import Order, Payment, PaymentEvent, Permission, Product, Role, User
from app.schemas.common import Register
from app.services.audit.service import record


def seed_roles(db):
    permissions = {p.permission_key: p for p in db.scalars(select(Permission)).all()}
    for key in PERMISSIONS:
        if key not in permissions:
            permissions[key] = Permission(permission_key=key, description=key.replace('.', ': '))
            db.add(permissions[key])
    roles = {r.name: r for r in db.scalars(select(Role)).all()}
    for name, keys in ROLE_PERMISSIONS.items():
        if name not in roles:
            roles[name] = Role(name=name, description=f'Default {name} role')
            db.add(roles[name])
        roles[name].permissions = [permissions[key] for key in sorted(keys)]
    db.flush()


def seed_samples(db):
    now = utcnow() - timedelta(days=1)
    samples = [('Wireless Keyboard', 'Electronics', '79.90', '4.50', 28),
               ('USB-C Dock', 'Electronics', '149.00', '4.70', 12),
               ('Ergonomic Chair', 'Furniture', '299.00', '4.20', 0),
               ('Desk Lamp', 'Furniture', '45.00', '4.10', 40),
               ('Noise Cancelling Headphones', 'Electronics', '199.00', '4.80', 8)]
    for name, category, price, rating, stock in samples:
        if not db.scalar(select(Product).where(Product.name == name)):
            db.add(Product(name=name, category=category, description=f'{name} for modern workspaces',
                           price=Decimal(price), rating=Decimal(rating), stock_quantity=stock))
    for number, amount, status, customer in [
        (1021, '79.90', 'successful', 'Asha Rao'), (1022, '149.00', 'successful', 'Arjun Shah'),
        (1023, '299.00', 'failed', 'Neha Patel'), (1024, '199.00', 'failed', 'Sam Wilson'),
        (1025, '45.00', 'pending', 'Riya Das'),
    ]:
        if db.scalar(select(Order).where(Order.order_number == f'ORD-{number}')):
            continue
        order = Order(order_number=f'ORD-{number}', customer_name=customer, total_amount=Decimal(amount),
                      status='paid' if status == 'successful' else 'awaiting_payment', created_at=now)
        db.add(order)
        db.flush()
        payment = Payment(payment_reference=f'PAY-{number}', order_id=order.id, amount=Decimal(amount),
                          status=status, payment_method='card', failure_reason='Insufficient funds' if status == 'failed' else None,
                          created_at=now, updated_at=now)
        db.add(payment)
        db.flush()
        db.add(PaymentEvent(payment_id=payment.id, event_type='initiated', event_code='PAYMENT_CREATED',
                            message='Payment request accepted', created_at=now))
        if status != 'pending':
            db.add(PaymentEvent(payment_id=payment.id, event_type=status,
                event_code='INSUFFICIENT_FUNDS' if status == 'failed' else 'CAPTURED',
                message='Issuer declined: insufficient funds' if status == 'failed' else 'Payment captured',
                created_at=now + timedelta(seconds=2)))
    db.flush()


def create_admin(db):
    settings = get_settings()
    if not settings.seed_admin_email or not settings.seed_admin_password:
        raise ValueError('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create an administrator')
    data = Register(name='Administrator', email=TypeAdapter(EmailStr).validate_python(settings.seed_admin_email),
                    password=settings.seed_admin_password.get_secret_value())
    email = str(data.email).lower()
    if db.scalar(select(User).where(User.email == email)):
        raise ValueError('Account already exists; seed CLI never promotes existing accounts or resets passwords')
    role = db.scalar(select(Role).where(Role.name == 'Admin'))
    user = User(name=data.name, email=email, password_hash=hash_password(data.password), roles=[role])
    db.add(user)
    db.flush()
    record(db, user, 'users.bootstrap_admin', 'user', user.id)


def create_manager(db):
    settings = get_settings()
    if not settings.seed_manager_name or not settings.seed_manager_email or not settings.seed_manager_password:
        raise ValueError('Set SEED_MANAGER_NAME, SEED_MANAGER_EMAIL, and SEED_MANAGER_PASSWORD to create a manager')
    data = Register(name=settings.seed_manager_name,
                    email=TypeAdapter(EmailStr).validate_python(settings.seed_manager_email),
                    password=settings.seed_manager_password.get_secret_value())
    email = str(data.email).lower()
    if db.scalar(select(User).where(User.email == email)):
        raise ValueError('Account already exists; seed CLI never promotes existing accounts or resets passwords')
    role = db.scalar(select(Role).where(Role.name == 'Manager'))
    if role is None:
        raise ValueError('Manager role is not initialized')
    user = User(name=data.name, email=email, password_hash=hash_password(data.password), roles=[role])
    db.add(user)
    db.flush()
    record(db, user, 'users.bootstrap_manager', 'user', user.id)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sample', action='store_true', help='Add deterministic sample business records')
    account = parser.add_mutually_exclusive_group()
    account.add_argument('--admin', action='store_true', help='Create a new admin from environment credentials')
    account.add_argument('--manager', action='store_true', help='Create a new manager from environment credentials')
    args = parser.parse_args()
    with SessionLocal.begin() as db:
        seed_roles(db)
        if args.sample:
            seed_samples(db)
        if args.admin:
            create_admin(db)
        if args.manager:
            create_manager(db)
    print('Database initialization completed.')


if __name__ == '__main__':
    main()
