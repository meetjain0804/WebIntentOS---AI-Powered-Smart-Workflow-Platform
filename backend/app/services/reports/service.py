from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException
import pandas as pd
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.permissions import check_owner, is_admin
from app.models import GeneratedReport, Order, Payment, User
from app.repositories.business import date_conditions, get_or_404
from app.schemas.common import Page, ReportHistoryOut, ReportOut, SalesSummary, SalesTrendPoint
from app.services.audit.service import record


def summary(db, dates):
    order_filter = date_conditions(Order.created_at, dates.start_date, dates.end_date)
    payment_filter = date_conditions(Payment.created_at, dates.start_date, dates.end_date)
    count, order_total = db.execute(select(func.count(Order.id), func.coalesce(func.sum(Order.total_amount), 0)).where(*order_filter)).one()
    revenue = db.scalar(select(func.coalesce(func.sum(Payment.amount), 0)).where(*payment_filter, Payment.status == 'successful'))
    successful = db.scalar(select(func.count(Payment.id)).where(*payment_filter, Payment.status == 'successful'))
    failed = db.scalar(select(func.count(Payment.id)).where(*payment_filter, Payment.status == 'failed'))
    return SalesSummary(total_revenue=revenue, total_orders=count, successful_payments=successful,
                        failed_payments=failed, average_order_value=(order_total / count if count else Decimal('0')).quantize(Decimal('.01')))


def trends(db, dates):
    if (dates.end_date - dates.start_date).days > 366:
        raise HTTPException(422, 'Choose a date range of at most 366 days for trends')
    payment_day = func.date(Payment.created_at)
    order_day = func.date(Order.created_at)
    payments = db.execute(select(
        payment_day,
        func.coalesce(func.sum(Payment.amount).filter(Payment.status == 'successful'), 0),
        func.count(Payment.id).filter(Payment.status == 'successful'),
        func.count(Payment.id).filter(Payment.status == 'failed'),
    ).where(*date_conditions(Payment.created_at, dates.start_date, dates.end_date))
      .group_by(payment_day)).all()
    orders = db.execute(select(order_day, func.count(Order.id))
                        .where(*date_conditions(Order.created_at, dates.start_date, dates.end_date))
                        .group_by(order_day)).all()
    points = {}
    for day, revenue, successful, failed in payments:
        key = date.fromisoformat(str(day))
        points[key] = {'date': key, 'revenue': revenue, 'orders': 0,
                       'successful_payments': successful, 'failed_payments': failed}
    for day, count in orders:
        key = date.fromisoformat(str(day))
        point = points.setdefault(key, {'date': key, 'revenue': Decimal('0'), 'orders': 0,
                                        'successful_payments': 0, 'failed_payments': 0})
        point['orders'] = count
    return [SalesTrendPoint.model_validate(points[key]) for key in sorted(points)]


def spreadsheet_value(value):
    # Prevent spreadsheet formula injection from customer-controlled text.
    if isinstance(value, str) and value.lstrip().startswith(('=', '+', '-', '@')):
        return "'" + value
    return value


def export(db, user, dates, run_id=None):
    storage = get_settings().storage_dir.resolve()
    storage.mkdir(parents=True, exist_ok=True)
    report_id = uuid4()
    filename = f'{report_id}.xlsx'
    target = storage / filename
    temporary = storage / f'{report_id}.tmp.xlsx'
    totals = summary(db, dates)
    # Cap synchronous exports to keep memory and request duration bounded.
    rows = db.scalars(select(Order).where(*date_conditions(Order.created_at, dates.start_date, dates.end_date)).order_by(Order.created_at, Order.id).limit(10001)).all()
    if len(rows) > 10000:
        raise HTTPException(422, 'Export exceeds 10000 orders; choose a smaller date range')
    data = [{'order_number': spreadsheet_value(o.order_number), 'customer_name': spreadsheet_value(o.customer_name),
             'total_amount': float(o.total_amount), 'status': spreadsheet_value(o.status), 'created_at_utc': o.created_at.isoformat()} for o in rows]
    try:
        with pd.ExcelWriter(temporary, engine='openpyxl') as writer:
            pd.DataFrame([{k: float(v) if isinstance(v, Decimal) else v for k, v in totals.model_dump().items()}]).to_excel(writer, sheet_name='Summary', index=False)
            pd.DataFrame(data, columns=['order_number', 'customer_name', 'total_amount', 'status', 'created_at_utc']).to_excel(writer, sheet_name='Orders', index=False)
        temporary.replace(target)
        report = GeneratedReport(id=report_id, user_id=user.id, report_name=f'Sales {dates.start_date} to {dates.end_date}', report_type='xlsx', file_path=filename,
                                 start_date=dates.start_date, end_date=dates.end_date)
        db.add(report)
        db.flush()
        # Session rollback hooks remove files if their metadata transaction fails.
        db.info.setdefault('pending_report_files', []).append(target)
        record(db, user, 'reports.generate_excel', 'report', report.id, run_id=run_id,
               details={'start_date': dates.start_date, 'end_date': dates.end_date})
        return ReportOut.model_validate(report)
    except Exception:
        temporary.unlink(missing_ok=True)
        target.unlink(missing_ok=True)
        raise


def history(db, user, params):
    query = select(GeneratedReport, User.name).join(User, User.id == GeneratedReport.user_id)
    if not is_admin(user):
        query = query.where(GeneratedReport.user_id == user.id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.execute(query.order_by(GeneratedReport.created_at.desc(), GeneratedReport.id)
                      .offset((params.page - 1) * params.page_size).limit(params.page_size)).all()
    return Page[ReportHistoryOut](items=[
        ReportHistoryOut.model_validate({**ReportOut.model_validate(report).model_dump(), 'created_by': name})
        for report, name in rows], total=total, page=params.page, page_size=params.page_size)


def download(db, user, report_id):
    report = get_or_404(db, GeneratedReport, report_id)
    check_owner(report, user)
    root = get_settings().storage_dir.resolve()
    path = (root / report.file_path).resolve()
    if not path.is_relative_to(root) or path.suffix != '.xlsx' or not path.is_file():
        raise HTTPException(404, 'Report file not found')
    record(db, user, 'reports.download', 'report', report.id)
    return path, f'sales-{report.id}.xlsx'
