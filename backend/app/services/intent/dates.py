from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.schemas.common import DateRange
from app.schemas.intent import DateSelection
from app.services.intent.errors import NeedsClarification


def resolve_dates(selection: DateSelection, timezone_name: str, now: datetime | None = None) -> DateRange | None:
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(ZoneInfo(timezone_name))
    today = local.date()
    if selection.expression and (selection.start_date or selection.end_date):
        raise NeedsClarification('Please choose either a relative period or explicit start and end dates.')
    expression = selection.expression
    if expression in ('today', 'yesterday'):
        start = end = today - timedelta(days=expression == 'yesterday')
    elif expression in ('this week', 'last week'):
        start = today - timedelta(days=today.weekday())
        if expression == 'last week':
            start -= timedelta(days=7)
        end = start + timedelta(days=6)
    elif expression in ('this month', 'last month'):
        start = today.replace(day=1)
        if expression == 'last month':
            end = start - timedelta(days=1)
            start = end.replace(day=1)
        else:
            end = (start.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
    elif selection.start_date or selection.end_date:
        if not selection.start_date or not selection.end_date:
            raise NeedsClarification('Please specify both a start date and an end date.')
        start, end = selection.start_date, selection.end_date
    else:
        return None
    if start > end or end.year == 9999:
        raise NeedsClarification('Please provide a valid start and end date in chronological order.')
    if selection.basis == 'local_time':
        zone = ZoneInfo(timezone_name)
        if any(datetime.combine(day, datetime.min.time(), zone).utcoffset() != timedelta(0)
               for day in (start, end + timedelta(days=1))):
            raise NeedsClarification('The current actions use UTC calendar days. May I use UTC calendar dates instead of exact local-time boundaries?')
    return DateRange(start_date=start, end_date=end)
