from decimal import Decimal

from django.db.models import Avg, Count, F, Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.models import Student
from academics.models import Exam, Result
from config.permissions import IsStaffRole
from payments.models import Payment

from .filters import clean_date_range, clean_id, payment_filter, student_filter

# Every grade Result.calculate_grade can return, best first.
GRADES = ('A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'F')

# Share of the total marks needed to pass: below 40% is grade F.
PASS_SHARE = Decimal('0.4')

MAX_EXAMS = 500


class PaymentReportViewSet(viewsets.ViewSet):
    """
    Payment reports — reflect only payments that actually happened.

    The system intentionally does NOT track expected fees, dues, or
    "supposed to pay" amounts. All figures here are actuals.

    Every endpoint accepts the same filters: course, intake, semester,
    student, fee_type, date_from and date_to. Course, intake and semester
    are the student's current ones.
    """

    permission_classes = [IsStaffRole]

    @action(detail=False, methods=['get'])
    def semester_wise(self, request):
        """Payment summary grouped by the student's current semester."""
        semester_payments = Payment.objects.filter(
            payment_filter(request.query_params),
        ).values(
            'student__semester',
        ).annotate(
            total_amount=Sum('amount_paid'),
            total_discount=Sum('discount_amount'),
            payment_count=Count('id'),
            student_count=Count('student', distinct=True),
        ).order_by('student__semester')

        result = []
        for item in semester_payments:
            result.append({
                'semester': item['student__semester'],
                'total_amount': float(item['total_amount'] or 0),
                'total_discount': float(item['total_discount'] or 0),
                'net_amount': float(
                    (item['total_amount'] or 0) - (item['total_discount'] or 0)
                ),
                'payment_count': item['payment_count'],
                'student_count': item['student_count'],
            })

        return Response({
            'report_type': 'semester_wise',
            'filters': request.query_params.dict(),
            'data': result,
        })

    @action(detail=False, methods=['get'])
    def current_semester(self, request):
        """Totals and latest payments for the given filters."""
        payments = Payment.objects.filter(
            payment_filter(request.query_params),
        ).select_related('student', 'student__user').order_by('-payment_date')

        stats = payments.aggregate(
            total_amount=Sum('amount_paid'),
            total_discount=Sum('discount_amount'),
            payment_count=Count('id'),
            student_count=Count('student', distinct=True),
        )

        payment_list = []
        for p in payments[:100]:
            payment_list.append({
                'id': p.id,
                'student_name': p.student.user.get_full_name(),
                'student_id': p.student.student_id,
                'amount_paid': float(p.amount_paid),
                'discount_amount': float(p.discount_amount),
                'payment_date': p.payment_date,
                'payment_method': p.payment_method,
                'fee_type': p.fee_type,
                'payment_regularity': p.payment_regularity,
            })

        return Response({
            'report_type': 'current_semester',
            'filters': request.query_params.dict(),
            'stats': {
                'total_amount': float(stats['total_amount'] or 0),
                'total_discount': float(stats['total_discount'] or 0),
                'net_amount': float(
                    (stats['total_amount'] or 0) - (stats['total_discount'] or 0)
                ),
                'payment_count': stats['payment_count'],
                'student_count': stats['student_count'],
            },
            'payments': payment_list,
        })

    @action(detail=False, methods=['get'])
    def fee_type_summary(self, request):
        """Payment summary grouped by fee type label."""
        fee_type_payments = Payment.objects.filter(
            payment_filter(request.query_params),
        ).exclude(
            fee_type__isnull=True,
        ).exclude(fee_type='').values('fee_type').annotate(
            total_amount=Sum('amount_paid'),
            payment_count=Count('id'),
        ).order_by('-total_amount')

        result = []
        for item in fee_type_payments:
            result.append({
                'fee_type': item['fee_type'],
                'total_amount': float(item['total_amount'] or 0),
                'payment_count': item['payment_count'],
            })

        return Response({
            'report_type': 'fee_type_summary',
            'filters': request.query_params.dict(),
            'data': result,
        })

    @action(detail=False, methods=['get'])
    def daily(self, request):
        """Payments received on each date, oldest first."""
        days = Payment.objects.filter(
            payment_filter(request.query_params),
        ).values('payment_date').annotate(
            total_amount=Sum('amount_paid'),
            total_discount=Sum('discount_amount'),
            payment_count=Count('id'),
        ).order_by('payment_date')

        return Response({
            'report_type': 'daily',
            'filters': request.query_params.dict(),
            'data': [
                {
                    'date': day['payment_date'],
                    'total_amount': float(day['total_amount'] or 0),
                    'total_discount': float(day['total_discount'] or 0),
                    'payment_count': day['payment_count'],
                }
                for day in days
            ],
        })

    @action(detail=False, methods=['get'])
    def student_ledger(self, request):
        """Every payment one student made, oldest first."""
        student_id = clean_id(request.query_params, 'student')
        if not student_id:
            raise ValidationError({'student': 'This parameter is required.'})
        student = get_object_or_404(
            Student.objects.select_related('user'), pk=student_id,
        )

        payments = list(Payment.objects.filter(
            payment_filter(request.query_params),
        ).order_by('payment_date', 'id'))

        # The fees set for each semester, or the student's own fees when a
        # semester has no Dues record. The Fees page follows the same rule.
        set_fees = {s.semester: s for s in student.semester_summaries.with_new_fees()}

        return Response({
            'report_type': 'student_ledger',
            'filters': request.query_params.dict(),
            'student': {
                'id': student.id,
                'student_id': student.student_id,
                'name': student.user.get_full_name(),
                'course': student.course,
                'intake': student.intake,
                'semester': student.semester,
            },
            'totals': {
                'payment_count': len(payments),
                'amount_paid': float(sum(p.amount_paid for p in payments)),
                'discount_amount': float(sum(p.discount_amount for p in payments)),
                'late_fine': float(sum(p.late_fine for p in payments)),
            },
            'payments': [
                {
                    'id': p.id,
                    'payment_date': p.payment_date,
                    'fee_type': p.fee_type,
                    'fee_type_display': p.get_fee_type_display() or 'Not set',
                    'semester': p.semester,
                    'semester_fee': float(set_fees.get(p.semester, student).semester_fee),
                    'monthly_tuition_fee': float(
                        set_fees.get(p.semester, student).monthly_tuition_fee),
                    'received_to_date': (
                        float(set_fees[p.semester].received_to_date)
                        if p.semester in set_fees else None),
                    'payment_method_display': p.get_payment_method_display(),
                    'transaction_id': p.transaction_id,
                    'amount_paid': float(p.amount_paid),
                    'discount_amount': float(p.discount_amount),
                    'late_fine': float(p.late_fine),
                    'remarks': p.remarks,
                }
                for p in payments
            ],
        })


class ResultReportViewSet(viewsets.ViewSet):
    """
    ViewSet for result/academic reports.
    """

    permission_classes = [IsStaffRole]

    @action(detail=False, methods=['get'])
    def exam_summary(self, request):
        """Average marks and pass rate of each exam, latest first."""
        params = request.query_params
        exams = Exam.objects.select_related('subject')
        for field in ('course', 'semester'):
            if params.get(field):
                exams = exams.filter(**{field: params[field]})
        date_from, date_to = clean_date_range(params)
        if date_from:
            exams = exams.filter(exam_date__gte=date_from)
        if date_to:
            exams = exams.filter(exam_date__lte=date_to)

        marks = Result.objects.filter(student_filter(params))
        if any(params.get(name) for name in ('intake', 'major', 'student')):
            # These pick out students, so skip exams none of them sat.
            exams = exams.filter(pk__in=marks.values('exam'))
        exams = list(exams.order_by('-exam_date', 'name')[:MAX_EXAMS])

        stats = {
            row['exam']: row
            for row in marks.filter(exam__in=exams).order_by().values('exam').annotate(
                total=Count('id'),
                average=Avg('marks_obtained'),
                passed=Count('id', filter=Q(
                    marks_obtained__gte=F('exam__total_marks') * PASS_SHARE)),
            )
        }

        data = []
        for exam in exams:
            row = stats.get(exam.id, {'total': 0, 'average': 0, 'passed': 0})
            total, average = row['total'], float(row['average'] or 0)
            data.append({
                'exam_id': exam.id,
                'exam_name': exam.name,
                'exam_type': exam.exam_type,
                'exam_type_display': exam.get_exam_type_display(),
                'course': exam.course,
                'semester': exam.semester,
                'subject_name': exam.subject.name if exam.subject else None,
                'exam_date': exam.exam_date,
                'total_marks': exam.total_marks,
                'total_students': total,
                'average_marks': average,
                'average_percentage': (
                    round(average / exam.total_marks * 100, 1) if exam.total_marks else 0
                ),
                'passed': row['passed'],
                'failed': total - row['passed'],
                'pass_rate': row['passed'] / total * 100 if total else 0,
            })

        return Response({
            'report_type': 'exam_summary',
            'filters': params.dict(),
            'data': data,
        })

    @action(detail=False, methods=['get'])
    def grade_distribution(self, request):
        """How many results got each grade, for the given filters."""
        params = request.query_params
        query = student_filter(params)
        for field in ('course', 'semester'):
            if params.get(field):
                query &= Q(**{f'student__{field}': params[field]})
        exam_id = clean_id(params, 'exam_id')
        if exam_id:
            query &= Q(exam_id=exam_id)
        date_from, date_to = clean_date_range(params)
        if date_from:
            query &= Q(exam__exam_date__gte=date_from)
        if date_to:
            query &= Q(exam__exam_date__lte=date_to)

        grade_counts = dict.fromkeys(GRADES, 0)
        for result in Result.objects.filter(query).select_related('subject'):
            grade_counts[result.calculate_grade()] += 1

        return Response({
            'report_type': 'grade_distribution',
            'filters': params.dict(),
            'total_results': sum(grade_counts.values()),
            'distribution': grade_counts,
        })
