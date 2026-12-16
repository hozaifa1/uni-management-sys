"""
Who may call what. ACCESS lists every API action and the roles allowed to use
it; a new endpoint that is missing from the table fails the test run.
"""
from datetime import date
from urllib.parse import urlencode

from django.contrib.auth import get_user_model
from django.db import transaction
from django.urls import get_resolver, reverse
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from academics.models import Attendance, Exam, MajorMinorOption, Result, Subject
from accounts.models import Student
from payments.models import (
    AdmissionRecord, DailyAccount, Expense, ExpenseCategory, ExpenseSchedule,
    FeeStructure, Payment, SemesterSummary,
)
from students.models import Course, Teacher

User = get_user_model()

ROLES = {'A': 'ADMIN', 'C': 'COORDINATOR', 'T': 'TEACHER', 'S': 'STUDENT'}

# A = admin, C = coordinator (data entry), T = teacher, S = student.
ACCESS = {
    'UserViewSet': {
        'A': 'list create retrieve update partial_update destroy reset_password',
        'ACTS': 'me change_password',
    },
    'LoginView': {'ACTS': 'logout', 'public': 'login'},
    'StudentViewSet': {
        'ACTS': 'list retrieve profile',
        'AC': 'create',
        'A': 'update partial_update destroy',
    },
    'CourseViewSet': {
        'ACTS': 'list retrieve active',
        'AC': 'create',
        'A': 'update partial_update destroy',
    },
    'TeacherViewSet': {
        'AC': 'list retrieve active profile',
        'A': 'create update partial_update destroy',
    },
    'MajorMinorOptionViewSet': {
        'ACTS': 'list retrieve by_course',
        'AC': 'create',
        'A': 'update partial_update destroy',
    },
    'SubjectViewSet': {
        'ACTS': 'list retrieve by_semester',
        'ACT': 'results',
        'AC': 'create',
        'A': 'update partial_update destroy',
    },
    'ExamViewSet': {
        'ACTS': 'list retrieve upcoming',
        'ACT': 'results statistics',
        'AC': 'create',
        'A': 'update partial_update destroy',
    },
    'ResultViewSet': {
        'ACTS': 'list retrieve student_results report_card generate_report_card',
        'ACT': 'create bulk_upload generate_bulk_report_cards',
        'AT': 'update partial_update destroy',
    },
    'AttendanceViewSet': {
        'ACTS': 'list retrieve student_attendance',
        'ACT': 'create bulk_submit hierarchy roster history session_details',
        'AT': 'update partial_update destroy update_status update_session_date '
              'delete_session',
    },
    'PaymentViewSet': {
        'ACS': 'list retrieve recent student_payments',
        'AC': 'create statistics',
        'A': 'update partial_update destroy',
    },
    'ExpenseViewSet': {
        'AC': 'list retrieve create summary monthly dues_overview',
        'A': 'update partial_update destroy',
    },
    'ExpenseCategoryViewSet': {
        'AC': 'list retrieve create', 'A': 'update partial_update destroy',
    },
    'ExpenseScheduleViewSet': {
        'AC': 'list retrieve create', 'A': 'update partial_update destroy',
    },
    'SemesterSummaryViewSet': {
        'ACS': 'list retrieve',
        'AC': 'create dues_overview',
        'A': 'update partial_update destroy bulk_update_receivables',
    },
    'AdmissionRecordViewSet': {'AC': 'list retrieve'},
    'DailyAccountViewSet': {'AC': 'list retrieve cashflow'},
    'FeeStructureViewSet': {'AC': 'list retrieve'},
    'PaymentReportViewSet': {
        'ACT': 'semester_wise current_semester fee_type_summary daily student_ledger',
    },
    'ResultReportViewSet': {'ACT': 'exam_summary grade_distribution'},
    'AttendanceReportViewSet': {'ACT': 'summary records'},
}

PASSWORD = 'plum-Kettle-41'
SESSION = {'course': 'BBA', 'intake': '20th', 'semester': '1st'}


def make_student(number, name):
    user = User.objects.create_user(
        username=f'S-{number}', first_name=name, last_name='Test', role='STUDENT',
    )
    return Student.objects.create(
        user=user, student_id=f'S-{number}', session='2025-2026', **SESSION,
    )


class RoleTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = {
            letter: User.objects.create_user(f'user-{role}', password=PASSWORD, role=role)
            for letter, role in ROLES.items() if letter != 'S'
        }
        cls.alice = make_student(1, 'Alice')
        cls.bob = make_student(2, 'Bob')
        cls.empty_student = make_student(3, 'Nobody')
        cls.users['S'] = cls.alice.user
        cls.alice.user.set_password(PASSWORD)
        cls.alice.user.save()
        cls.spare_user = User.objects.create_user('spare', role='TEACHER')

        cls.course = Course.objects.create(name='C', code='C1', duration_months=1, fee=1)
        cls.teacher = Teacher.objects.create(
            user=User.objects.create_user('tutor', role='TEACHER'), subjects='x',
            qualification='x', joining_date=date(2026, 1, 1), monthly_salary=1,
        )
        cls.major = MajorMinorOption.objects.create(course='BBA', name='M', code='M1')
        cls.subject = Subject.objects.create(
            name='Maths', code='T-1', course_code='BBA', semester='1st')
        cls.unused_subject = Subject.objects.create(name='Art', code='T-2')
        cls.exam = Exam.objects.create(
            name='Final', exam_type='final', subject=cls.subject, course='BBA',
            semester='1st', exam_date=date(2026, 5, 1), total_marks=100)
        cls.unused_exam = Exam.objects.create(
            name='Later', exam_type='final', course='BBA', semester='2nd',
            exam_date=date(2026, 6, 1), total_marks=100)

        cls.results, cls.attendance, cls.payments, cls.summaries = {}, {}, {}, {}
        for student in (cls.alice, cls.bob):
            cls.results[student.pk] = Result.objects.create(
                student=student, exam=cls.exam, subject=cls.subject, marks_obtained=50)
            cls.attendance[student.pk] = Attendance.objects.create(
                student=student, subject=cls.subject, date=date(2026, 3, 1),
                status='present', **SESSION)
            cls.payments[student.pk] = Payment.objects.create(
                student=student, payment_date=date.today(), fee_type='tuition',
                amount_paid=500)
            cls.summaries[student.pk] = SemesterSummary.objects.create(
                student=student, semester='1st Sem', program='BBA')

        cls.category = ExpenseCategory.objects.create(name='Rent X', kind='rent')
        cls.unused_category = ExpenseCategory.objects.create(name='Unused', kind='rent')
        cls.schedule = ExpenseSchedule.objects.create(
            category=cls.category, amount_per_period=10, frequency='monthly',
            start_date=date(2026, 1, 1))
        cls.expense = Expense.objects.create(
            category=cls.category, amount=10, expense_date=date.today())
        cls.admission = AdmissionRecord.objects.create(student=cls.bob)
        cls.daily = DailyAccount.objects.create(description='x', date=date.today())
        cls.fee = FeeStructure.objects.create(program='BBA')

    def as_role(self, letter):
        # Reload, because some actions change the user object they are given.
        user = User.objects.get(pk=self.users[letter].pk) if letter else None
        self.client.force_authenticate(user)


class AccessTableTests(RoleTestCase):
    """Call every action as every role and compare with ACCESS."""

    def routes(self, patterns=None):
        for pattern in patterns or get_resolver().url_patterns:
            if hasattr(pattern, 'url_patterns'):
                yield from self.routes(pattern.url_patterns)
                continue
            view = pattern.callback
            if 'format' in pattern.pattern.regex.groupindex:
                continue
            # DRF adds 'head' to this dict on the first request.
            actions = dict(getattr(view, 'actions', None) or {})
            actions.pop('head', None)
            for method, action in actions.items():
                yield (view.cls.__name__, action, method, pattern.name,
                       view.initkwargs.get('detail'))

    def target(self, view, action):
        """The record an action works on; for students it is their own."""
        destroy = action == 'destroy'
        return {
            'UserViewSet': self.spare_user,
            'StudentViewSet': self.empty_student if destroy else self.alice,
            'CourseViewSet': self.course,
            'TeacherViewSet': self.teacher,
            'MajorMinorOptionViewSet': self.major,
            'SubjectViewSet': self.unused_subject if destroy else self.subject,
            'ExamViewSet': self.unused_exam if destroy else self.exam,
            'ResultViewSet': self.results[self.alice.pk],
            'AttendanceViewSet': self.attendance[self.alice.pk],
            'PaymentViewSet': self.payments[self.alice.pk],
            'ExpenseViewSet': self.expense,
            'ExpenseCategoryViewSet': self.unused_category,
            'ExpenseScheduleViewSet': self.schedule,
            'SemesterSummaryViewSet': self.summaries[self.alice.pk],
            'AdmissionRecordViewSet': self.admission,
            'DailyAccountViewSet': self.daily,
            'FeeStructureViewSet': self.fee,
        }[view].pk

    def payload(self, view, action):
        """Query or body that makes the action succeed."""
        alice, subject, exam = self.alice.pk, self.subject.pk, self.exam.pk
        passwords = {'password': PASSWORD, 'password_confirm': PASSWORD}
        payment = {'student': alice, 'payment_date': '2026-02-02', 'amount_paid': 5,
                   'fee_type': 'tuition', 'payment_method': 'cash'}
        mark = {'student': alice, 'subject': self.unused_subject.pk,
                'date': '2026-02-02', 'status': 'present', **SESSION}
        result = {'student': alice, 'exam': self.unused_exam.pk, 'subject': subject,
                  'marks_obtained': 10}
        course = {'name': 'D', 'code': 'D1', 'duration_months': 1, 'fee': 1}
        teacher = {'subjects': 's', 'qualification': 'q',
                   'joining_date': '2026-01-01', 'monthly_salary': 1}
        major = {'course': 'BBA', 'name': 'N', 'code': 'N1'}
        new_exam = {'name': 'N', 'exam_type': 'final', 'course': 'BBA', 'semester': '3rd',
                    'subject': subject, 'exam_date': '2026-07-01', 'total_marks': 100}
        expense = {'category': self.category.pk, 'amount': 5,
                   'expense_date': '2026-02-02', 'description': 'x'}
        schedule = {'category': self.category.pk, 'amount_per_period': 5,
                    'frequency': 'monthly', 'start_date': '2026-02-02'}
        summary = {'student': alice, 'semester': '2nd Sem', 'program': 'BBA'}
        held = {**SESSION, 'subject': subject, 'date': '2026-03-01'}
        return {
            'UserViewSet': {
                'create': {'username': 'new-user', 'role': 'COORDINATOR', **passwords},
                'update': {'username': 'spare2', 'role': 'TEACHER'},
                'partial_update': {'first_name': 'New'},
                'reset_password': passwords,
                'change_password': {
                    'old_password': PASSWORD, 'new_password': PASSWORD + 'x',
                    'new_password_confirm': PASSWORD + 'x'},
            },
            'StudentViewSet': {
                'create': {'username': 'S-9', 'password': PASSWORD, 'full_name': 'New One'},
                'update': {'session': '2026-2027'},
                'partial_update': {'session': '2026-2027'},
            },
            'CourseViewSet': {'create': course, 'update': course},
            'TeacherViewSet': {
                'create': {'username': 'newt', 'email': 't@example.com',
                           'password': PASSWORD, 'first_name': 'a', 'last_name': 'b',
                           **teacher},
                'update': teacher,
            },
            'MajorMinorOptionViewSet': {
                'create': major, 'update': major, 'by_course': {'course': 'BBA'},
            },
            'SubjectViewSet': {
                'create': {'name': 'N', 'code': 'N1'},
                'update': {'name': 'N', 'code': 'N1'},
                'by_semester': {'course_code': 'BBA'},
            },
            'ExamViewSet': {'create': new_exam, 'update': new_exam},
            'ResultViewSet': {
                'create': result, 'update': result,
                'partial_update': {'marks_obtained': 11},
                'bulk_upload': {'exam_id': self.unused_exam.pk, 'results': [
                    {'student_id': 'S-1', 'subject_code': 'T-1', 'marks_obtained': 9}]},
                'student_results': {'student_id': alice},
                'generate_report_card': {'student_id': alice},
                'generate_bulk_report_cards': {'exam_id': exam},
            },
            'AttendanceViewSet': {
                'create': mark, 'update': mark, 'partial_update': {'remarks': 'x'},
                'bulk_submit': {
                    **SESSION, 'subject_id': subject, 'date': '2026-02-02',
                    'attendance': [{'student_id': alice, 'status': 'absent'}]},
                'update_status': {'status': 'absent'},
                'update_session_date': {
                    **SESSION, 'subject_id': subject,
                    'old_date': '2026-03-01', 'new_date': '2026-03-02'},
                'delete_session': held, 'session_details': held, 'roster': held,
                'student_attendance': {'student_id': alice},
            },
            'PaymentViewSet': {
                'create': payment, 'update': payment,
                'partial_update': {'amount_paid': 9},
                'student_payments': {'student_id': alice},
            },
            'ExpenseViewSet': {
                'create': expense, 'update': expense, 'partial_update': {'amount': 6},
            },
            'ExpenseCategoryViewSet': {
                'create': {'name': 'N', 'kind': 'rent'},
                'update': {'name': 'N', 'kind': 'rent'},
            },
            'ExpenseScheduleViewSet': {'create': schedule, 'update': schedule},
            'SemesterSummaryViewSet': {
                'create': summary, 'update': summary,
                'bulk_update_receivables': {
                    'scope': 'student', 'target': {'student': alice},
                    'fields': {'semester_fee': 1}},
            },
            'PaymentReportViewSet': {'student_ledger': {'student': alice}},
        }.get(view, {}).get(action, {})

    def call(self, letter, view, action, method, url):
        self.as_role(letter)
        payload = self.payload(view, action)
        if (view, action) == ('LoginView', 'logout') and letter:
            payload = {'refresh': str(RefreshToken.for_user(self.users[letter]))}
        if method == 'get':
            return self.client.get(url, payload)
        if action == 'delete_session':
            return self.client.delete(f'{url}?{urlencode(payload)}')
        return getattr(self.client, method)(url, payload, format='json')

    def test_every_action_for_every_role(self):
        expected = {
            (view, action): letters
            for view, groups in ACCESS.items()
            for letters, actions in groups.items()
            for action in actions.split()
        }
        seen = set()
        for view, action, method, name, detail in self.routes():
            key = (view, action)
            seen.add(key)
            self.assertIn(key, expected, 'Decide who may use this endpoint in ACCESS')
            if expected[key] == 'public':
                continue
            url = reverse(name, args=[self.target(view, action)] if detail else [])
            for letter in [None, *ROLES]:
                role = ROLES.get(letter, 'signed out')
                with self.subTest(view=view, action=action, role=role):
                    savepoint = transaction.savepoint()
                    response = self.call(letter, view, action, method, url)
                    transaction.savepoint_rollback(savepoint)
                    if letter is None:
                        self.assertEqual(response.status_code, 401)
                    elif letter in expected[key]:
                        self.assertLess(
                            response.status_code, 300, getattr(response, 'data', ''))
                    else:
                        self.assertEqual(response.status_code, 403)
        self.assertEqual(set(expected) - seen, set(), 'ACCESS lists unknown actions')


class StudentOwnRecordsTests(RoleTestCase):
    def setUp(self):
        self.as_role('S')

    def test_lists_contain_only_own_records(self):
        for path, key in (
            ('accounts/students', 'id'), ('payments/payments', 'student'),
            ('payments/payments/recent', 'student'),
            ('payments/semester-summaries', 'student'),
            ('academics/results', 'student'), ('academics/attendance', 'student'),
        ):
            with self.subTest(path=path):
                response = self.client.get(f'/api/{path}/')
                self.assertEqual(response.status_code, 200, response.content)
                owners = {row[key] for row in response.json()['results']}
                self.assertEqual(owners, {self.alice.pk})

                response = self.client.get(
                    f'/api/{path}/', {'user': self.bob.user.pk, 'student': self.bob.pk})
                self.assertNotIn(
                    self.bob.pk, {row[key] for row in response.json()['results']})

    def test_other_students_records_are_hidden(self):
        bob = self.bob.pk
        for path in (
            f'accounts/students/{bob}/', f'accounts/students/{bob}/profile/',
            f'payments/payments/{self.payments[bob].pk}/',
            f'payments/semester-summaries/{self.summaries[bob].pk}/',
            f'academics/results/{self.results[bob].pk}/',
            f'academics/results/{self.results[bob].pk}/report_card/',
            f'academics/attendance/{self.attendance[bob].pk}/',
            f'academics/results/generate_report_card/?student_id={bob}',
        ):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(f'/api/{path}').status_code, 404)

    def test_asking_for_another_student_returns_nothing_of_theirs(self):
        params = {'student_id': self.bob.pk}
        self.assertEqual(
            self.client.get('/api/payments/payments/student_payments/', params).json(), [])
        self.assertEqual(
            self.client.get('/api/academics/results/student_results/', params).json()['count'],
            0)
        own = self.client.get('/api/academics/attendance/student_attendance/', params).json()
        self.assertEqual(own['student_id'], self.alice.pk)

    def test_student_login_without_a_profile_sees_nothing(self):
        self.client.force_authenticate(User.objects.create_user('orphan', role='STUDENT'))
        for path in ('accounts/students', 'payments/payments', 'academics/results'):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(f'/api/{path}/').json()['count'], 0)

    def test_nobody_can_raise_their_own_role(self):
        for letter in 'CTS':
            user = self.users[letter]
            for method in ('patch', 'put'):
                with self.subTest(role=ROLES[letter], method=method):
                    self.as_role(letter)
                    getattr(self.client, method)(f'/api/accounts/users/{user.pk}/', {
                        'username': user.username, 'role': 'ADMIN',
                        'is_staff': True, 'is_superuser': True,
                    }, format='json')
                    fresh = User.objects.get(pk=user.pk)
                    self.assertEqual(fresh.role, ROLES[letter])
                    self.assertFalse(fresh.is_staff or fresh.is_superuser)


class CoordinatorAddOnlyTests(RoleTestCase):
    """Adding through the bulk forms must not change what is already saved."""

    def setUp(self):
        self.as_role('C')

    def submit(self, *marks):
        return self.client.post('/api/academics/attendance/bulk_submit/', {
            **SESSION, 'subject_id': self.subject.pk, 'date': '2026-03-01',
            'attendance': [{'student_id': s.pk, 'status': m} for s, m in marks],
        }, format='json')

    def saved(self, student):
        return Attendance.objects.filter(student=student, date=date(2026, 3, 1)).first()

    def test_bulk_attendance_cannot_change_saved_marks(self):
        response = self.submit((self.empty_student, 'present'), (self.alice, 'absent'))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.saved(self.alice).status, 'present')
        self.assertIsNone(self.saved(self.empty_student), 'nothing may be half saved')

    def test_bulk_attendance_can_add_missing_students(self):
        before = self.saved(self.alice).updated_at
        response = self.submit((self.empty_student, 'absent'), (self.alice, 'present'))
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual((response.json()['created'], response.json()['updated']), (1, 0))
        self.assertEqual(self.saved(self.empty_student).status, 'absent')
        self.assertEqual(self.saved(self.alice).updated_at, before)

    def test_bulk_results_cannot_change_saved_marks(self):
        response = self.client.post('/api/academics/results/bulk_upload/', {
            'exam_id': self.exam.pk, 'results': [
                {'student_id': 'S-1', 'subject_code': 'T-1', 'marks_obtained': 99},
                {'student_id': 'S-3', 'subject_code': 'T-1', 'marks_obtained': 70},
            ],
        }, format='json').json()
        self.assertEqual((response['created'], response['errors']), (1, 1))
        saved = Result.objects.get(pk=self.results[self.alice.pk].pk)
        self.assertEqual(saved.marks_obtained, 50)

    def test_teacher_can_still_correct_attendance(self):
        self.as_role('T')
        self.assertEqual(self.submit((self.alice, 'absent')).status_code, 200)
        self.assertEqual(self.saved(self.alice).status, 'absent')
