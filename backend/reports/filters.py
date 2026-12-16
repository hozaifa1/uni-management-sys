"""Shared query-string parsing for the report endpoints."""

from datetime import datetime

from django.db.models import Q
from rest_framework.exceptions import ValidationError

# "All exam fees" covers every exam fee type.
FEE_TYPE_GROUPS = {'exam_fees': ['mt_exam_fee', 'nu_exam_fee', 'nu_improvement_fee']}


def clean_id(params, name):
    """Return a numeric id from the query string, or None when absent."""
    value = params.get(name)
    if not value:
        return None
    try:
        return int(value)
    except ValueError:
        raise ValidationError({name: 'Must be a number.'})


def clean_date_range(params):
    """Return (date_from, date_to), either of which may be None."""
    dates = []
    for name in ('date_from', 'date_to'):
        value = params.get(name)
        if not value:
            dates.append(None)
            continue
        try:
            dates.append(datetime.strptime(value, '%Y-%m-%d').date())
        except ValueError:
            raise ValidationError({name: 'Use the format YYYY-MM-DD.'})

    date_from, date_to = dates
    if date_from and date_to and date_from > date_to:
        raise ValidationError({'date_to': 'Must not be before date_from.'})
    return date_from, date_to


def student_filter(params):
    """Build the Result filter for which students to include."""
    query = Q()
    if params.get('intake'):
        query &= Q(student__intake=params['intake'])
    for name, field in (('major', 'student__major_id'), ('student', 'student_id')):
        value = clean_id(params, name)
        if value:
            query &= Q(**{field: value})
    return query


def payment_filter(params):
    """Build the Payment filter shared by every payment report."""
    query = Q()
    for field in ('course', 'intake', 'semester'):
        if params.get(field):
            query &= Q(**{f'student__{field}': params[field]})

    student = clean_id(params, 'student')
    if student:
        query &= Q(student_id=student)

    fee_type = params.get('fee_type')
    if fee_type:
        query &= Q(fee_type__in=FEE_TYPE_GROUPS.get(fee_type, [fee_type]))

    date_from, date_to = clean_date_range(params)
    if date_from:
        query &= Q(payment_date__gte=date_from)
    if date_to:
        query &= Q(payment_date__lte=date_to)
    return query
