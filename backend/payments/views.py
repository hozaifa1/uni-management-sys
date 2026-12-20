from datetime import datetime, timedelta

from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction
from django.db.models import Count, F, OuterRef, Subquery, Sum
from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from config.permissions import COORDINATOR, OwnRecordsMixin, RolePermission

from .models import (
    AdmissionRecord,
    DailyAccount,
    Expense,
    ExpenseCategory,
    ExpenseSchedule,
    FeeStructure,
    Payment,
    SemesterSummary,
)
from .serializers import (
    AdmissionRecordSerializer,
    DailyAccountSerializer,
    ExpenseCategorySerializer,
    ExpenseScheduleSerializer,
    ExpenseSerializer,
    FeeStructureSerializer,
    PaymentDetailSerializer,
    PaymentSerializer,
    PaymentStatisticsSerializer,
    SemesterSummarySerializer,
)


class PaymentViewSet(OwnRecordsMixin, viewsets.ModelViewSet):
    """
    ViewSet for Payment model CRUD operations.
    """

    queryset = Payment.objects.select_related('student', 'student__user').all()
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    add_roles = (COORDINATOR,)
    student_actions = ('list', 'retrieve', 'recent', 'student_payments')
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['student', 'payment_method', 'payment_date', 'fee_type', 'semester']
    search_fields = [
        'student__student_id', 'student__user__first_name',
        'student__user__last_name', 'transaction_id',
    ]
    ordering_fields = ['payment_date', 'amount_paid']
    ordering = ['-payment_date']

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return PaymentDetailSerializer
        return PaymentSerializer

    def create(self, request, *args, **kwargs):
        """Add one payment, or a list of payments that all save or all fail."""
        if not isinstance(request.data, list):
            return super().create(request, *args, **kwargs)
        serializer = self.get_serializer(data=request.data, many=True, allow_empty=False)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'])
    def statistics(self, request):
        """
        Payment statistics — actuals only.

        Returns total revenue (sum of payments), total expenses, net profit,
        student count, and monthly breakdown. No "expected" / "due" figures.
        """
        total_revenue = Payment.objects.aggregate(
            total=Sum('amount_paid'),
        )['total'] or 0

        total_expenses = Expense.objects.aggregate(
            total=Sum('amount'),
        )['total'] or 0

        net_profit = total_revenue - total_expenses

        from accounts.models import Student
        total_students = Student.objects.count()

        # Monthly breakdown for last 12 months
        monthly_breakdown = []
        today = datetime.now()

        for i in range(12):
            month_date = today - timedelta(days=30 * i)

            month_revenue = Payment.objects.filter(
                payment_date__year=month_date.year,
                payment_date__month=month_date.month,
            ).aggregate(total=Sum('amount_paid'))['total'] or 0

            month_expenses = Expense.objects.filter(
                expense_date__year=month_date.year,
                expense_date__month=month_date.month,
            ).aggregate(total=Sum('amount'))['total'] or 0

            monthly_breakdown.append({
                'month': month_date.strftime('%B %Y'),
                'revenue': float(month_revenue),
                'expenses': float(month_expenses),
                'profit': float(month_revenue - month_expenses),
            })

        monthly_breakdown.reverse()

        def _pct_change(curr, prev):
            curr = float(curr or 0)
            prev = float(prev or 0)
            if prev == 0:
                return None
            return round(((curr - prev) / prev) * 100, 1)

        revenue_this_month = monthly_breakdown[-1]['revenue'] if monthly_breakdown else 0
        revenue_last_month = monthly_breakdown[-2]['revenue'] if len(monthly_breakdown) >= 2 else 0
        expenses_this_month = monthly_breakdown[-1]['expenses'] if monthly_breakdown else 0
        expenses_last_month = monthly_breakdown[-2]['expenses'] if len(monthly_breakdown) >= 2 else 0

        data = {
            'total_revenue': total_revenue,
            'total_expenses': total_expenses,
            'net_profit': net_profit,
            'total_students': total_students,
            'revenue_this_month': revenue_this_month,
            'expenses_this_month': expenses_this_month,
            'revenue_trend_pct': _pct_change(revenue_this_month, revenue_last_month),
            'expense_trend_pct': _pct_change(expenses_this_month, expenses_last_month),
            'monthly_breakdown': monthly_breakdown,
        }

        serializer = PaymentStatisticsSerializer(data)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def recent(self, request):
        """Get recent payments (last 30 days)."""
        thirty_days_ago = datetime.now() - timedelta(days=30)
        recent_payments = self.get_queryset().filter(payment_date__gte=thirty_days_ago)

        page = self.paginate_queryset(recent_payments)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = self.get_serializer(recent_payments, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def student_payments(self, request):
        """Get payments for a specific student."""
        student_id = request.query_params.get('student_id')

        if not student_id:
            return Response(
                {'error': 'student_id parameter is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payments = self.get_queryset().filter(student__id=student_id)
        serializer = self.get_serializer(payments, many=True)
        return Response(serializer.data)


class ExpenseCategoryViewSet(viewsets.ModelViewSet):
    """Manage user-defined expense categories."""

    queryset = ExpenseCategory.objects.all()
    serializer_class = ExpenseCategorySerializer
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    add_roles = (COORDINATOR,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['kind', 'is_active']
    search_fields = ['name']
    ordering_fields = ['name', 'kind']
    ordering = ['kind', 'name']


class ExpenseScheduleViewSet(viewsets.ModelViewSet):
    """Manage recurring expense obligations."""

    queryset = ExpenseSchedule.objects.select_related('category').all()
    serializer_class = ExpenseScheduleSerializer
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    add_roles = (COORDINATOR,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['category', 'frequency', 'is_active']
    search_fields = ['payee', 'category__name']
    ordering_fields = ['start_date', 'amount_per_period']
    ordering = ['category', 'payee']


class ExpenseViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Expense model CRUD operations.
    """

    queryset = Expense.objects.select_related(
        'created_by', 'category', 'schedule', 'schedule__category',
    ).all()
    serializer_class = ExpenseSerializer
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    add_roles = (COORDINATOR,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['category', 'schedule', 'expense_type', 'expense_date']
    search_fields = ['description', 'paid_to', 'period_label', 'category__name']
    ordering_fields = ['expense_date', 'amount']
    ordering = ['-expense_date']

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Total spent grouped by category."""
        summary = (
            Expense.objects
            .values('category', 'category__name', 'category__kind')
            .annotate(total=Sum('amount'), count=Count('id'))
            .order_by('-total')
        )
        return Response(list(summary))

    @action(detail=False, methods=['get'])
    def monthly(self, request):
        """Monthly expense breakdown by category."""
        month = int(request.query_params.get('month', datetime.now().month))
        year = int(request.query_params.get('year', datetime.now().year))

        monthly_expenses = Expense.objects.filter(
            expense_date__year=year,
            expense_date__month=month,
        )

        breakdown = list(
            monthly_expenses
            .values('category', 'category__name', 'category__kind')
            .annotate(total=Sum('amount'), count=Count('id'))
            .order_by('-total')
        )

        total = monthly_expenses.aggregate(total=Sum('amount'))['total'] or 0

        return Response({
            'month': f'{month}/{year}',
            'total_expenses': total,
            'breakdown': breakdown,
        })

    @action(detail=False, methods=['get'], url_path='dues-overview')
    def dues_overview(self, request):
        """
        Per-category outstanding dues across all active schedules.

        For each active ExpenseSchedule:
          expected = periods_elapsed * amount_per_period
          paid     = sum(expenses linked to this schedule)
          due      = expected - paid

        Aggregated by category, then a totals row.
        """
        schedules = ExpenseSchedule.objects.select_related('category').filter(is_active=True)

        # Paid totals keyed by schedule id (one query).
        paid_by_schedule = dict(
            Expense.objects
            .filter(schedule__in=schedules)
            .values_list('schedule')
            .annotate(s=Sum('amount'))
            .values_list('schedule', 's')
        )

        by_category = {}
        for sched in schedules:
            cat = sched.category
            slot = by_category.setdefault(cat.id, {
                'category_id': cat.id,
                'category_name': cat.name,
                'category_kind': cat.kind,
                'expected_total': 0,
                'paid_total': 0,
                'outstanding': 0,
                'schedule_count': 0,
            })
            expected = sched.expected_total()
            paid = int(paid_by_schedule.get(sched.id, 0) or 0)
            slot['expected_total'] += expected
            slot['paid_total'] += paid
            slot['outstanding'] += (expected - paid)
            slot['schedule_count'] += 1

        rows = sorted(by_category.values(), key=lambda r: -r['outstanding'])

        totals = {
            'expected_total': sum(r['expected_total'] for r in rows),
            'paid_total': sum(r['paid_total'] for r in rows),
            'outstanding': sum(r['outstanding'] for r in rows),
            'schedule_count': sum(r['schedule_count'] for r in rows),
        }

        return Response({'categories': rows, 'totals': totals})


class SemesterSummaryViewSet(OwnRecordsMixin, viewsets.ModelViewSet):
    """
    Per-student-per-semester financial summary (dues, balances, attendance).
    Sourced from Excel ledger originally; admins can edit receivable fees.
    """

    # Worked out on read, so editing or deleting a fee corrects the total.
    queryset = SemesterSummary.objects.select_related('student', 'student__user').annotate(
        newly_received=Subquery(
            Payment.objects.filter(
                student=OuterRef('student'),
                semester=OuterRef('semester'),
                fee_type__in=('semester_fee', 'tuition'),
                counts_toward_dues=True,
            ).order_by().values('student').annotate(
                total=Sum(F('amount_paid') - F('discount_amount')),
            ).values('total'),
        ),
    )
    serializer_class = SemesterSummarySerializer
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    add_roles = (COORDINATOR,)
    student_actions = ('list', 'retrieve')
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['student', 'semester', 'program', 'intake_batch']
    search_fields = ['student__roll_number', 'student__full_name']
    ordering_fields = ['semester', 'closing_balance', 'cumulative_due_after_semester']
    ordering = ['-cumulative_due_after_semester']

    # Fee fields that admins can bulk-edit via bulk_update_receivables.
    EDITABLE_FEE_FIELDS = {
        'semester_fee',
        'monthly_tuition_fee',
        'midterm_1_fee',
        'midterm_2_fee',
        'nu_exam_fee',
        'library_deposit',
        'total_receivable_end_of_semester',
        'receivable_at_mt_exam',
        'total_payable_at_form_fillup',
    }

    @action(detail=False, methods=['get'])
    def dues_overview(self, request):
        """Total outstanding dues across the institution."""
        agg = SemesterSummary.objects.aggregate(
            total_due=Sum('cumulative_due_after_semester'),
            total_received=Sum('cumulative_received_after_semester'),
        )
        return Response({
            'total_due': agg['total_due'] or 0,
            'total_received': agg['total_received'] or 0,
            'student_count': SemesterSummary.objects.values('student').distinct().count(),
        })

    @action(detail=False, methods=['post'], url_path='bulk-update-receivables')
    def bulk_update_receivables(self, request):
        """
        Bulk-edit receivable fee fields across a scope.

        Body: {
          "scope": "student" | "intake" | "semester" | "course",
          "target": { ...filters depending on scope... },
            - student:  {"student": <id>}
            - intake:   {"intake_batch": "14th", "program": "BBA" (optional),
                         "semester": "1st Sem" (optional)}
            - semester: {"semester": "1st Sem", "program": "BBA" (optional),
                         "intake_batch": "14th" (optional)}
            - course:   {"program": "BBA"}
          "fields": {"semester_fee": 1000, ...}  // only EDITABLE_FEE_FIELDS
        }
        """
        scope = (request.data.get('scope') or '').strip()
        target = request.data.get('target') or {}
        raw_fields = request.data.get('fields') or {}

        if scope not in {'student', 'intake', 'semester', 'course'}:
            return Response(
                {'error': "scope must be one of: student, intake, semester, course."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Whitelist + coerce update fields.
        clean_fields: dict = {}
        for key, value in raw_fields.items():
            if key not in self.EDITABLE_FEE_FIELDS:
                continue
            if value is None or value == '':
                continue
            try:
                clean_fields[key] = int(float(value))
            except (TypeError, ValueError):
                return Response(
                    {'error': f"Field '{key}' must be numeric."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        if not clean_fields:
            return Response(
                {'error': 'No editable fields provided.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Build the scoped queryset.
        qs = SemesterSummary.objects.all()
        if scope == 'student':
            sid = target.get('student')
            if not sid:
                return Response(
                    {'error': "scope=student requires target.student (id)."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            qs = qs.filter(student_id=sid)
        elif scope == 'intake':
            ib = target.get('intake_batch')
            if not ib:
                return Response(
                    {'error': "scope=intake requires target.intake_batch."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            qs = qs.filter(intake_batch=ib)
            if target.get('program'):
                qs = qs.filter(program=target['program'])
            if target.get('semester'):
                qs = qs.filter(semester=target['semester'])
        elif scope == 'semester':
            sem = target.get('semester')
            if not sem:
                return Response(
                    {'error': "scope=semester requires target.semester."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            qs = qs.filter(semester=sem)
            if target.get('program'):
                qs = qs.filter(program=target['program'])
            if target.get('intake_batch'):
                qs = qs.filter(intake_batch=target['intake_batch'])
        elif scope == 'course':
            prog = target.get('program')
            if not prog:
                return Response(
                    {'error': "scope=course requires target.program."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            qs = qs.filter(program=prog)

        updated = qs.update(**clean_fields)
        return Response({
            'updated': updated,
            'fields': clean_fields,
            'scope': scope,
            'target': target,
        })


class AdmissionRecordViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AdmissionRecord.objects.select_related('student', 'student__user').all()
    serializer_class = AdmissionRecordSerializer
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['program', 'intake_batch']
    search_fields = ['roll_number', 'name', 'registration_number']
    ordering_fields = ['admission_date']
    ordering = ['-admission_date']


class DailyAccountViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = DailyAccount.objects.all()
    serializer_class = DailyAccountSerializer
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['year_group', 'date']
    search_fields = ['description']
    ordering_fields = ['date']
    ordering = ['-date']

    @action(detail=False, methods=['get'])
    def cashflow(self, request):
        """Monthly cashflow rollup from daily ledger."""
        from django.db.models.functions import TruncMonth
        rows = (
            DailyAccount.objects
            .exclude(date__isnull=True)
            .annotate(m=TruncMonth('date'))
            .values('m')
            .annotate(
                receive=Sum('cash_receive'),
                expense=Sum('cash_expense'),
            )
            .order_by('m')
        )
        return Response([
            {
                'month': r['m'].strftime('%Y-%m') if r['m'] else None,
                'receive': float(r['receive'] or 0),
                'expense': float(r['expense'] or 0),
                'net': float((r['receive'] or 0) - (r['expense'] or 0)),
            }
            for r in rows
        ])


class FeeStructureViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = FeeStructure.objects.all()
    serializer_class = FeeStructureSerializer
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR,)
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['program']
    ordering_fields = ['order']
    ordering = ['program', 'order']
