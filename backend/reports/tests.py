from datetime import date

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from academics.models import Attendance, Exam, Result, Subject
from accounts.models import Student
from payments.models import Payment, SemesterSummary

User = get_user_model()


class ReportTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            username='report-admin', email='admin@example.com', role='ADMIN',
        )
        cls.alice = cls.make_student('S-1', 'Alice', semester='2nd')
        cls.bob = cls.make_student('S-2', 'Bob', semester='2nd')

        for student, day, fee_type, amount in (
            (cls.alice, date(2026, 1, 10), 'tuition', 1000),
            (cls.alice, date(2026, 2, 10), 'mt_exam_fee', 200),
            (cls.alice, date(2026, 3, 10), 'nu_exam_fee', 300),
            (cls.bob, date(2026, 2, 15), 'tuition', 5000),
        ):
            Payment.objects.create(
                student=student, payment_date=day, fee_type=fee_type,
                amount_paid=amount,
            )

        cls.maths = Subject.objects.create(name='Maths', code='T-101')
        cls.english = Subject.objects.create(name='English', code='T-102')
        for subject, day, semester, alice, bob in (
            (cls.maths, date(2026, 1, 5), '1st', 'present', 'present'),
            (cls.maths, date(2026, 6, 5), '2nd', 'present', 'absent'),
            (cls.english, date(2026, 6, 5), '2nd', 'absent', 'absent'),
        ):
            for student, status in ((cls.alice, alice), (cls.bob, bob)):
                Attendance.objects.create(
                    student=student, subject=subject, date=day, status=status,
                    course='BBA', intake='20th', semester=semester,
                )

    @staticmethod
    def make_student(student_id, name, semester):
        user = User.objects.create_user(
            username=student_id, email=f'{student_id}@example.com',
            first_name=name, last_name='Test', role='STUDENT',
        )
        return Student.objects.create(
            user=user, student_id=student_id, course='BBA', intake='20th',
            semester=semester, session='2025-2026',
        )

    def setUp(self):
        self.client.force_authenticate(self.admin)

    def get(self, path, **params):
        response = self.client.get(f'/api/reports/{path}/', params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()


class PaymentReportTests(ReportTestCase):
    def test_selected_student_is_not_counted_as_the_whole_cohort(self):
        filters = {'course': 'BBA', 'intake': '20th', 'semester': '2nd'}
        self.assertEqual(
            self.get('payments/current_semester', **filters)['stats']['student_count'], 2,
        )
        stats = self.get(
            'payments/current_semester', student=self.alice.id, **filters,
        )['stats']
        self.assertEqual(stats['student_count'], 1)
        self.assertEqual(stats['total_amount'], 1500)

    def test_fee_type_filter_applies_to_every_summary(self):
        for endpoint in ('semester_wise', 'fee_type_summary'):
            data = self.get(f'payments/{endpoint}', fee_type='tuition')['data']
            self.assertEqual(sum(row['total_amount'] for row in data), 6000)

    def test_ledger_lists_one_students_payments_by_date(self):
        data = self.get('payments/student_ledger', student=self.alice.id)
        self.assertEqual(
            [p['payment_date'] for p in data['payments']],
            ['2026-01-10', '2026-02-10', '2026-03-10'],
        )
        self.assertEqual(data['totals']['amount_paid'], 1500)

    def test_ledger_shows_the_fees_set_for_each_semester(self):
        Student.objects.filter(pk=self.alice.pk).update(semester_fee=4000, monthly_tuition_fee=900)
        SemesterSummary.objects.create(
            student=self.alice, semester='1st Sem', semester_fee=6000, monthly_tuition_fee=1000,
            semester_total_received=9000)
        Payment.objects.filter(student=self.alice, fee_type='tuition').update(
            semester='1st Sem', counts_toward_dues=True)

        data = self.get('payments/student_ledger', student=self.alice.id)

        self.assertEqual(
            [(p['semester_fee'], p['monthly_tuition_fee']) for p in data['payments']],
            [(6000, 1000), (4000, 900), (4000, 900)],
        )
        self.assertEqual(
            [p['received_to_date'] for p in data['payments']], [10000, None, None])

    def test_ledger_filters_by_date_range_inclusively(self):
        data = self.get(
            'payments/student_ledger', student=self.alice.id,
            date_from='2026-02-10', date_to='2026-03-10',
        )
        self.assertEqual(data['totals'], {
            'payment_count': 2, 'amount_paid': 500.0,
            'discount_amount': 0.0, 'late_fine': 0.0,
        })

    def test_exam_fees_covers_every_exam_type(self):
        Payment.objects.create(
            student=self.alice, payment_date=date(2026, 4, 10),
            fee_type='nu_improvement_fee', amount_paid=1600,
        )
        data = self.get(
            'payments/student_ledger', student=self.alice.id, fee_type='exam_fees',
        )
        self.assertEqual(
            [p['fee_type'] for p in data['payments']],
            ['mt_exam_fee', 'nu_exam_fee', 'nu_improvement_fee'],
        )
        self.assertEqual(
            data['payments'][-1]['fee_type_display'], 'Improvement/Retake NU Exam Fee',
        )

    def test_daily_groups_payments_by_date(self):
        data = self.get('payments/daily', date_from='2026-02-01')['data']
        self.assertEqual(
            [(d['date'], d['total_amount'], d['payment_count']) for d in data],
            [('2026-02-10', 200, 1), ('2026-02-15', 5000, 1), ('2026-03-10', 300, 1)],
        )
        data = self.get('payments/daily', student=self.alice.id)['data']
        self.assertEqual([d['total_amount'] for d in data], [1000, 200, 300])

    def test_bad_input_is_rejected(self):
        url = '/api/reports/payments/student_ledger/'
        for params, expected in (
            ({}, 400),
            ({'student': 'abc'}, 400),
            ({'student': 999999}, 404),
            ({'student': self.alice.id, 'date_from': '10/02/2026'}, 400),
            ({'student': self.alice.id, 'date_from': '2026-03-01', 'date_to': '2026-02-01'}, 400),
        ):
            with self.subTest(params=params):
                self.assertEqual(self.client.get(url, params).status_code, expected)


class AttendanceReportTests(ReportTestCase):
    def test_totals_count_classes_not_rows(self):
        self.assertEqual(self.get('attendance/summary')['totals'], {
            'classes_held': 3, 'student_count': 2,
            'present': 3, 'absent': 3, 'attendance_rate': 50.0,
        })

    def test_groups(self):
        data = self.get('attendance/summary')
        self.assertEqual(
            {row['semester']: row['classes_held'] for row in data['semesters']},
            {'1st': 1, '2nd': 2},
        )
        self.assertEqual(
            {row['subject_code']: row['classes_held'] for row in data['subjects']},
            {'T-101': 2, 'T-102': 1},
        )
        self.assertEqual(data['courses'][0]['classes_held'], 3)

    def test_student_history_includes_earlier_semesters(self):
        data = self.get('attendance/records', student=self.alice.id)
        self.assertEqual(data['count'], 3)
        self.assertEqual({r['semester'] for r in data['records']}, {'1st', '2nd'})
        self.assertEqual({r['student_id'] for r in data['records']}, {'S-1'})

    def test_one_class_lists_all_students(self):
        data = self.get(
            'attendance/records', subject=self.maths.id,
            date_from='2026-06-05', date_to='2026-06-05',
        )
        self.assertEqual(
            [(r['student_id'], r['status']) for r in data['records']],
            [('S-1', 'present'), ('S-2', 'absent')],
        )


class ResultReportTests(ReportTestCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.exams = [
            Exam.objects.create(
                name=name, exam_type='final', subject=subject, course='BBA',
                semester='1st', exam_date=day, total_marks=50,
            )
            for name, subject, day in (
                ('Maths final', cls.maths, date(2026, 4, 1)),
                ('English final', cls.english, date(2026, 5, 1)),
                ('Not held', None, date(2026, 6, 1)),
            )
        ]
        # Subjects are marked out of 100 for grades; exams out of 50.
        for student, exam, marks in (
            (cls.alice, 0, 50), (cls.bob, 0, 10), (cls.alice, 1, 25),
        ):
            Result.objects.create(
                student=student, exam=cls.exams[exam],
                subject=cls.exams[exam].subject, marks_obtained=marks,
            )

    def test_exam_summary(self):
        rows = {r['exam_name']: r for r in self.get('results/exam_summary')['data']}
        self.assertEqual(set(rows), {'Maths final', 'English final', 'Not held'})
        maths = rows['Maths final']
        self.assertEqual(
            (maths['total_students'], maths['average_marks'], maths['average_percentage'],
             maths['passed'], maths['failed'], maths['pass_rate']),
            (2, 30, 60, 1, 1, 50),
        )
        self.assertEqual(rows['Not held']['total_students'], 0)

    def test_exam_summary_filters(self):
        names = lambda **f: [r['exam_name'] for r in self.get('results/exam_summary', **f)['data']]
        self.assertEqual(names(student=self.bob.id), ['Maths final'])
        self.assertEqual(names(intake='19th'), [])
        self.assertEqual(names(date_from='2026-04-15', date_to='2026-05-15'), ['English final'])

    def test_every_grade_is_counted(self):
        for index, marks in enumerate((85, 76, 71, 66, 61, 56, 51, 46, 41, 5)):
            student = self.make_student(f'G-{index}', 'Graded', semester='2nd')
            student.intake = '19th'
            student.save()
            Result.objects.create(
                student=student, exam=self.exams[0], subject=self.maths,
                marks_obtained=marks)
        data = self.get('results/grade_distribution', intake='19th')
        self.assertEqual(data['total_results'], 10)
        self.assertEqual(set(data['distribution'].values()), {1})


class ReportPermissionTests(ReportTestCase):
    def test_students_cannot_open_reports(self):
        self.client.force_authenticate(self.alice.user)
        for path in (
            'payments/semester_wise', 'payments/current_semester',
            'payments/fee_type_summary', 'payments/student_ledger', 'payments/daily',
            'results/exam_summary', 'results/grade_distribution',
            'attendance/summary', 'attendance/records',
        ):
            with self.subTest(path=path):
                response = self.client.get(f'/api/reports/{path}/', {'student': self.bob.id})
                self.assertEqual(response.status_code, 403)
