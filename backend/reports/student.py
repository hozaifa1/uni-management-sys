"""The Accounts and Attendance reports shown on a student's profile."""

from .attendance import attendance_totals


def accounts_report(student):
    """
    Dues per semester and every payment, newest first. Students can see this,
    so office remarks are left out.
    """
    summaries = student.semester_summaries.with_new_fees().order_by('semester')
    payments = list(student.payments.order_by('-payment_date', '-id'))

    return {
        'semesters': [
            {
                'semester': s.semester,
                'semester_fee': float(s.semester_fee),
                'monthly_tuition_fee': float(s.monthly_tuition_fee),
                'received_to_date': float(s.received_to_date),
            }
            for s in summaries
        ],
        'payments': [
            {
                'id': p.id,
                'payment_date': p.payment_date,
                'fee_type_display': p.get_fee_type_display() or 'Not set',
                'semester': p.semester,
                'payment_method_display': p.get_payment_method_display(),
                'transaction_id': p.transaction_id,
                'discount_amount': float(p.discount_amount),
                'late_fine': float(p.late_fine),
                'received': float(p.net_amount()),
            }
            for p in payments
        ],
        'totals': {
            'payment_count': len(payments),
            'received': float(sum(p.net_amount() for p in payments)),
            'discount_amount': float(sum(p.discount_amount for p in payments)),
            'late_fine': float(sum(p.late_fine for p in payments)),
        },
    }


def attendance_report(student):
    """
    Attendance marked in the LMS: overall, per subject and per class.

    The class counts in SemesterSummary are not used. Those imported from the
    old sheets are a mix of counts and percentages, often with one side blank.
    """
    records = list(
        student.attendances.select_related('subject').order_by('-date', 'subject__code')
    )
    subjects = {}
    for record in records:
        key = (record.semester, record.subject.code, record.subject.name)
        subjects.setdefault(key, []).append(record.status)

    return {
        'totals': attendance_totals([record.status for record in records]),
        'subjects': [
            {
                'semester': semester,
                'subject_code': code,
                'subject_name': name,
                **attendance_totals(subjects[semester, code, name]),
            }
            for semester, code, name in sorted(
                subjects, key=lambda key: tuple(part or '' for part in key))
        ],
        'records': [
            {
                'id': record.id,
                'date': record.date,
                'semester': record.semester,
                'subject_code': record.subject.code,
                'subject_name': record.subject.name,
                'status': record.status,
            }
            for record in records
        ],
    }
