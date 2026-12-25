"""The welcome email a new student gets with their login."""
from unittest.mock import patch

from django.core import mail
from django.test import override_settings
from rest_framework.test import APITestCase

from accounts.models import Student, User
from accounts.test_roles import PASSWORD

NEW_PASSWORD = "kTq7-<b>&'x"


@override_settings(
    EMAIL_HOST_USER='lms@example.test', EMAIL_HOST_PASSWORD='secret',
    DEFAULT_FROM_EMAIL='IGMIS LMS <lms@example.test>',
)
class WelcomeEmailTests(APITestCase):
    def setUp(self):
        self.client.force_authenticate(
            User.objects.create_user('boss', password=PASSWORD, role='ADMIN'))

    def add_student(self, email='new@example.test'):
        response = self.client.post('/api/accounts/students/', {
            'username': 'S-9', 'password': NEW_PASSWORD, 'full_name': 'New One',
            'email': email, 'course': 'BBA', 'intake': '20th'}, format='multipart')
        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(Student.objects.filter(user__username='S-9').exists())
        self.assertNotIn('password', response.json())
        self.assertEqual(mail.outbox, [], 'adding a student must not send anything')
        self.url = f"/api/accounts/students/{response.json()['id']}/send_welcome_email/"

    def add_and_send(self, **student):
        self.add_student(**student)
        response = self.client.post(self.url, {'password': NEW_PASSWORD})
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()['welcome_email']

    def test_login_details_are_emailed_and_work(self):
        self.assertEqual(self.add_and_send(), 'sent')
        [message] = mail.outbox
        self.assertEqual(message.to, ['new@example.test'])
        for text in ('New One', 'S-9', NEW_PASSWORD, 'https://igmis-lms.vercel.app'):
            self.assertIn(text, message.body)
        html = message.alternatives[0][0]
        self.assertIn('kTq7-&lt;b&gt;&amp;&#x27;x', html)
        self.assertIn('cid:igmis-crest', html)
        self.assertIn(b'Content-ID: <igmis-crest>', message.message().as_bytes())
        self.assertEqual(self.client.post('/api/token/', {
            'username': 'S-9', 'password': NEW_PASSWORD}).status_code, 200)

    def test_a_wrong_password_is_never_emailed(self):
        self.add_student()
        self.assertEqual(self.client.post(self.url, {'password': '123456'}).status_code, 400)
        self.assertEqual(mail.outbox, [])

    def test_student_is_added_when_no_email_can_be_sent(self):
        self.assertEqual(self.add_and_send(email=''), 'no_address')
        self.assertEqual(mail.outbox, [])

    @override_settings(EMAIL_HOST_PASSWORD='')
    def test_student_is_added_before_an_email_account_is_set_up(self):
        self.assertEqual(self.add_and_send(), 'not_set_up')
        self.assertEqual(mail.outbox, [])

    def test_mail_server_trouble_keeps_the_student_and_hides_the_password(self):
        with patch('accounts.emails.EmailMultiAlternatives.send', side_effect=OSError('down')), \
                self.assertLogs('accounts.emails', 'ERROR') as logs:
            self.assertEqual(self.add_and_send(), 'failed')
        self.assertNotIn(NEW_PASSWORD, ''.join(logs.output))
