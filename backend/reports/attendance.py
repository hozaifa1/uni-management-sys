"""Attendance reports: class counts, per-class and per-student history."""

from django.db.models import Count, Q
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from academics.models import Attendance
from config.permissions import IsStaffRole

from .filters import clean_date_range, clean_id

# A class is one subject taught to one cohort on one day.
CLASS_FIELDS = (
    'date', 'course', 'intake', 'semester',
    'subject_id', 'subject__code', 'subject__name',
)

# Keeps the response under the host's body-size limit.
MAX_RECORDS = 15000


def _rate(present, total):
    return round(present / total * 100, 1) if total else 0


def attendance_totals(statuses):
    """Classes held, present, absent and rate for a list of statuses."""
    present = statuses.count('present')
    absent = statuses.count('absent')
    return {
        'classes_held': present + absent,
        'present': present,
        'absent': absent,
        'attendance_rate': _rate(present, present + absent),
    }


def _filtered(params):
    """Attendance matching the query string, by the cohort recorded on the day."""
    queryset = Attendance.objects.all()
    for field in ('course', 'intake', 'semester'):
        if params.get(field):
            queryset = queryset.filter(**{field: params[field]})

    subject = clean_id(params, 'subject')
    if subject:
        queryset = queryset.filter(subject_id=subject)
    student = clean_id(params, 'student')
    if student:
        queryset = queryset.filter(student_id=student)

    date_from, date_to = clean_date_range(params)
    if date_from:
        queryset = queryset.filter(date__gte=date_from)
    if date_to:
        queryset = queryset.filter(date__lte=date_to)
    return queryset


def _group_classes(classes, fields):
    """Roll the class list up to a coarser level, e.g. per course."""
    groups = {}
    for item in classes:
        key = tuple(item[field] for field in fields)
        group = groups.setdefault(key, {
            **{field: item[field] for field in fields},
            'classes_held': 0, 'present': 0, 'absent': 0,
        })
        group['classes_held'] += 1
        group['present'] += item['present']
        group['absent'] += item['absent']

    for group in groups.values():
        group['attendance_rate'] = _rate(
            group['present'], group['present'] + group['absent'],
        )
    return [groups[key] for key in sorted(groups)]


class AttendanceReportViewSet(viewsets.ViewSet):
    """Attendance reporting for staff."""

    permission_classes = [IsStaffRole]

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Classes held and attendance at every level, for the given filters."""
        queryset = _filtered(request.query_params).order_by()
        counts = {
            'present_count': Count('id', filter=Q(status='present')),
            'absent_count': Count('id', filter=Q(status='absent')),
        }

        classes = []
        for row in queryset.values(*CLASS_FIELDS).annotate(**counts).order_by(
            '-date', 'course', 'intake', 'semester', 'subject__code',
        ):
            total = row['present_count'] + row['absent_count']
            classes.append({
                'date': row['date'],
                'course': row['course'],
                'intake': row['intake'],
                'semester': row['semester'],
                'subject_id': row['subject_id'],
                'subject_code': row['subject__code'],
                'subject_name': row['subject__name'],
                'total_students': total,
                'present': row['present_count'],
                'absent': row['absent_count'],
                'attendance_rate': _rate(row['present_count'], total),
            })

        students = []
        for row in queryset.values(
            'student', 'student__student_id', 'student__course',
            'student__intake', 'student__user__first_name',
            'student__user__last_name',
        ).annotate(**counts).order_by('student__student_id'):
            total = row['present_count'] + row['absent_count']
            name = f"{row['student__user__first_name']} {row['student__user__last_name']}"
            students.append({
                'id': row['student'],
                'student_id': row['student__student_id'],
                'student_name': name.strip(),
                'course': row['student__course'],
                'intake': row['student__intake'],
                'classes_held': total,
                'present': row['present_count'],
                'absent': row['absent_count'],
                'attendance_rate': _rate(row['present_count'], total),
            })

        present = sum(item['present'] for item in classes)
        absent = sum(item['absent'] for item in classes)

        return Response({
            'report_type': 'attendance_summary',
            'totals': {
                'classes_held': len(classes),
                'student_count': len(students),
                'present': present,
                'absent': absent,
                'attendance_rate': _rate(present, present + absent),
            },
            'classes': classes,
            'students': students,
            'courses': _group_classes(classes, ('course',)),
            'intakes': _group_classes(classes, ('course', 'intake')),
            'semesters': _group_classes(classes, ('course', 'intake', 'semester')),
            'subjects': _group_classes(classes, ('subject_code', 'subject_name')),
        })

    @action(detail=False, methods=['get'])
    def records(self, request):
        """One row per student per class, for the given filters."""
        queryset = _filtered(request.query_params).select_related(
            'student__user', 'subject',
        ).order_by(
            '-date', 'course', 'intake', 'semester',
            'subject__code', 'student__student_id',
        )
        count = queryset.count()

        return Response({
            'report_type': 'attendance_records',
            'count': count,
            'truncated': count > MAX_RECORDS,
            'records': [
                {
                    'id': record.id,
                    'date': record.date,
                    'course': record.course,
                    'intake': record.intake,
                    'semester': record.semester,
                    'subject_code': record.subject.code,
                    'subject_name': record.subject.name,
                    'student_id': record.student.student_id,
                    'student_name': record.student.user.get_full_name(),
                    'status': record.status,
                }
                for record in queryset[:MAX_RECORDS]
            ],
        })
