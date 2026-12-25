"""The admin's user management, and what it does to people who are signed in."""
from rest_framework.test import APIClient, APITestCase

from academics.models import MajorMinorOption
from accounts.models import Student, User
from accounts.test_roles import PASSWORD, make_student
from payments.models import AdmissionRecord, Payment, SemesterSummary

URL = '/api/accounts/users/'
OTHER_PASSWORD = 'brisk-Lantern-72'


class UserManagementTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user('boss', password=PASSWORD, role='ADMIN')
        cls.worker = User.objects.create_user('worker', password=PASSWORD, role='COORDINATOR')
        cls.student = make_student(1, 'Alice')

    def setUp(self):
        self.client.force_authenticate(self.admin)

    def create(self, **changes):
        return self.client.post(URL, {
            'username': 'new-person', 'role': 'COORDINATOR',
            'password': OTHER_PASSWORD, 'password_confirm': OTHER_PASSWORD, **changes,
        }, format='json')

    def edit(self, user, **changes):
        return self.client.patch(f'{URL}{user.pk}/', changes, format='json')

    def reset(self, user, password=OTHER_PASSWORD, confirm=None):
        return self.client.post(
            f'{URL}{user.pk}/reset_password/',
            {'password': password, 'password_confirm': confirm or password}, format='json')

    def sign_in(self, username, password):
        """A browser signed in with a real token, or None if refused."""
        browser = APIClient()
        response = browser.post('/api/token/', {'username': username, 'password': password})
        if response.status_code != 200:
            return None
        browser.tokens = response.json()
        browser.credentials(HTTP_AUTHORIZATION=f"Bearer {browser.tokens['access']}")
        return browser

    def test_created_user_can_sign_in_with_the_chosen_role(self):
        for role in ('ADMIN', 'COORDINATOR', 'TEACHER'):
            with self.subTest(role=role):
                response = self.create(username=f'new-{role}', role=role)
                self.assertEqual(response.status_code, 201, response.content)
                me = self.sign_in(f'new-{role}', OTHER_PASSWORD).get(f'{URL}me/').json()
                self.assertEqual(me['role'], role)

    def test_create_refuses_bad_input(self):
        for changes, field in (
            ({'role': 'STUDENT'}, 'role'),
            ({'role': 'OWNER'}, 'role'),
            ({'username': 'worker'}, 'username'),
            ({'password_confirm': 'different'}, 'password'),
            ({'password': '', 'password_confirm': ''}, 'password'),
        ):
            with self.subTest(changes=changes):
                response = self.create(**changes)
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.json())
        self.assertFalse(User.objects.filter(username='new-person').exists())

    def test_role_must_be_chosen(self):
        response = self.client.post(URL, {
            'username': 'x', 'password': OTHER_PASSWORD, 'password_confirm': OTHER_PASSWORD})
        self.assertIn('role', response.json())

    def test_extra_fields_cannot_make_a_superuser(self):
        self.create(is_superuser=True, is_staff=True)
        self.edit(self.worker, is_superuser=True, is_staff=True)
        self.assertFalse(User.objects.filter(is_superuser=True).exists())
        self.assertFalse(User.objects.filter(is_staff=True).exists())

    def test_passwords_are_never_returned(self):
        for response in (self.create(), self.reset(self.worker), self.client.get(URL)):
            self.assertLess(response.status_code, 300)
            self.assertNotIn(OTHER_PASSWORD, response.content.decode())
            self.assertNotIn('pbkdf2', response.content.decode())
            self.assertNotIn('"password"', response.content.decode())

    def test_search_and_filters(self):
        for params, expected in (
            ({'search': 'alice'}, {'S-1'}),
            ({'role': 'COORDINATOR'}, {'worker'}),
            ({'is_active': 'false'}, set()),
        ):
            with self.subTest(params=params):
                rows = self.client.get(URL, params).json()['results']
                self.assertEqual({row['username'] for row in rows}, expected)

    def test_staff_are_listed_before_students(self):
        User.objects.create_user('tutor', role='TEACHER')
        rows = self.client.get(URL).json()['results']
        self.assertEqual(
            [row['username'] for row in rows], ['boss', 'worker', 'tutor', 'S-1'])

    def test_role_change_applies_at_once(self):
        browser = self.sign_in('worker', PASSWORD)
        self.assertEqual(browser.get(URL).status_code, 403)
        self.assertEqual(self.edit(self.worker, role='ADMIN').status_code, 200)
        self.assertEqual(browser.get(URL).status_code, 200)

    def test_password_reset_signs_the_user_out(self):
        browser = self.sign_in('worker', PASSWORD)
        self.assertEqual(self.reset(self.worker).status_code, 200)
        self.assertEqual(browser.get(f'{URL}me/').status_code, 401)
        renewed = APIClient().post(
            '/api/token/refresh/', {'refresh': browser.tokens['refresh']}).json()
        browser.credentials(HTTP_AUTHORIZATION=f"Bearer {renewed.get('access')}")
        self.assertEqual(browser.get(f'{URL}me/').status_code, 401)
        self.assertIsNone(self.sign_in('worker', PASSWORD))
        self.assertIsNotNone(self.sign_in('worker', OTHER_PASSWORD))

    def test_any_password_is_accepted(self):
        self.assertEqual(
            self.create(password='1', password_confirm='1').status_code, 201)
        self.assertIsNotNone(self.sign_in('new-person', '1'))
        self.assertEqual(self.reset(self.worker, 'worker').status_code, 200)
        self.assertIsNotNone(self.sign_in('worker', 'worker'))
        response = self.client.post('/api/accounts/students/', {
            'username': 'S-8', 'password': '123', 'full_name': 'New One'}, format='json')
        self.assertEqual(response.status_code, 201)

    def test_empty_or_mistyped_reset_is_refused(self):
        for args in (('',), (OTHER_PASSWORD, 'typo')):
            with self.subTest(args=args):
                self.assertEqual(self.reset(self.worker, *args).status_code, 400)
        self.assertIsNotNone(self.sign_in('worker', PASSWORD))

    def test_deactivated_user_is_locked_out_until_reactivated(self):
        browser = self.sign_in('worker', PASSWORD)
        self.assertEqual(self.edit(self.worker, is_active=False).status_code, 200)
        self.assertEqual(browser.get(f'{URL}me/').status_code, 401)
        self.assertIsNone(self.sign_in('worker', PASSWORD))
        self.edit(self.worker, is_active=True)
        self.assertIsNotNone(self.sign_in('worker', PASSWORD))

    def test_deleting_a_student_keeps_any_records(self):
        records = (
            lambda student: Payment.objects.create(
                student=student, payment_date='2026-01-05', amount_paid=100, fee_type='tuition'),
            lambda student: SemesterSummary.objects.create(student=student, semester='1st Sem'),
            lambda student: AdmissionRecord.objects.create(student=student),
        )
        for number, add_record in enumerate(records, start=50):
            student = make_student(number, 'Kept')
            record = add_record(student)
            with self.subTest(record=type(record).__name__):
                response = self.client.delete(f'/api/accounts/students/{student.pk}/')
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.json()['deactivated'])
                student.user.refresh_from_db()
                self.assertFalse(student.user.is_active)
                self.assertTrue(type(record).objects.filter(pk=record.pk).exists())

    def test_deleting_a_student_without_records_removes_them(self):
        response = self.client.delete(f'/api/accounts/students/{self.student.pk}/')
        self.assertEqual(response.status_code, 204)
        self.assertFalse(User.objects.filter(pk=self.student.user_id).exists())

    def test_admins_cannot_lock_themselves_out(self):
        User.objects.create_user('boss2', role='ADMIN')
        for changes in ({'role': 'TEACHER'}, {'is_active': False}):
            with self.subTest(changes=changes):
                self.assertEqual(self.edit(self.admin, **changes).status_code, 400)
        self.assertEqual(self.client.delete(f'{URL}{self.admin.pk}/').status_code, 400)
        self.assertEqual(self.edit(self.admin, first_name='Ann').status_code, 200)

    def test_last_active_admin_stays(self):
        # A signed-in admin who has just been deactivated is the only other one.
        last = User.objects.create_user('last', role='ADMIN')
        User.objects.filter(pk=self.admin.pk).update(is_active=False)
        for changes in ({'role': 'TEACHER'}, {'is_active': False}):
            with self.subTest(changes=changes):
                self.assertEqual(self.edit(last, **changes).status_code, 400)

    def test_only_a_superuser_can_touch_a_superuser(self):
        owner = User.objects.create_superuser('owner', password=PASSWORD, role='ADMIN')
        self.assertEqual(self.edit(owner, is_active=False).status_code, 403)
        self.assertEqual(self.reset(owner).status_code, 403)
        self.assertEqual(self.client.delete(f'{URL}{owner.pk}/').status_code, 403)

        second = User.objects.create_superuser('owner2', role='ADMIN')
        self.client.force_authenticate(owner)
        self.assertEqual(self.edit(second, role='TEACHER').status_code, 200)
        second.refresh_from_db()
        self.assertFalse(second.is_superuser or second.is_staff)

    def test_student_logins_keep_their_student_record(self):
        user = self.student.user
        self.assertEqual(self.edit(user, role='COORDINATOR').status_code, 400)
        self.assertEqual(self.edit(self.worker, role='STUDENT').status_code, 400)
        self.assertEqual(self.client.delete(f'{URL}{user.pk}/').status_code, 400)
        self.assertEqual(self.edit(user, is_active=False).status_code, 200)
        self.assertTrue(Student.objects.filter(pk=self.student.pk).exists())

    def test_failed_student_creation_leaves_no_login_behind(self):
        for username, changes in (('worker', {}), ('S-7', {'admission_date': 'nonsense'})):
            with self.subTest(username=username):
                before = User.objects.count()
                response = self.client.post('/api/accounts/students/', {
                    'username': username, 'password': OTHER_PASSWORD,
                    'full_name': 'New One', **changes}, format='json')
                self.assertEqual(response.status_code, 400)
                self.assertEqual(User.objects.count(), before)

    def add_student(self, **changes):
        return self.client.post('/api/accounts/students/', {
            'username': 'S-9', 'password': OTHER_PASSWORD, 'full_name': 'New One',
            'course': 'BBA', 'intake': '20th', **changes}, format='multipart')

    def test_new_student_phone_numbers_are_tidied(self):
        response = self.add_student(
            phone_number='01712-345678', father_phone='+880 1712 345678')
        self.assertEqual(response.status_code, 201, response.content)
        student = Student.objects.get(user__username='S-9')
        self.assertEqual(student.user.phone_number, '01712345678')
        self.assertEqual(student.father_phone, '+8801712345678')

    def test_two_numbers_in_one_phone_box_are_refused(self):
        response = self.add_student(phone_number='01712345678, 01812345678')
        self.assertEqual(response.status_code, 400)
        self.assertIn('phone_number', response.json())
        self.assertFalse(User.objects.filter(username='S-9').exists())

    def test_new_student_keeps_the_chosen_major(self):
        major = MajorMinorOption.objects.create(name='Finance', course='BBA')
        response = self.add_student(semester='7th', major=major.pk)
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(Student.objects.get(user__username='S-9').major, major)

    def test_taken_college_id_says_who_has_it(self):
        def message(username):
            response = self.client.post('/api/accounts/students/', {
                'username': username, 'password': OTHER_PASSWORD, 'full_name': 'New One'},
                format='json')
            self.assertEqual(response.status_code, 400)
            return response.json()['username'][0]

        user = self.student.user
        self.assertIn('Alice', message(user.username))
        self.assertNotIn('deactivated', message(user.username))
        self.edit(user, is_active=False)
        self.assertIn('deactivated', message(user.username))
        self.assertIn('Users page', message('worker'))
