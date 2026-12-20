from importlib import import_module

from django.apps import apps
from django.test import TestCase
from rest_framework.test import APITestCase

from accounts.models import Student, User

from .models import Expense, ExpenseCategory, Payment
from .serializers import ExpenseSerializer

migration = import_module('payments.migrations.0012_more_expense_categories')


class ExpenseCategoryMigrationTests(TestCase):
    def setUp(self):
        ExpenseCategory.objects.all().delete()

    def test_food_is_renamed_and_keeps_its_expenses(self):
        food = ExpenseCategory.objects.create(name='Food', kind='food')
        expense = Expense.objects.create(category=food, amount=100, expense_date='2026-12-01')

        migration.forwards(apps, None)

        expense.refresh_from_db()
        self.assertEqual(expense.category.name, 'Entertainment')
        self.assertEqual(expense.category.kind, 'entertainment')
        self.assertFalse(ExpenseCategory.objects.filter(name='Food').exists())

    def test_adds_each_category_once(self):
        ExpenseCategory.objects.create(name='stationery', kind='other')

        migration.forwards(apps, None)
        migration.forwards(apps, None)

        for name, _ in migration.NEW_CATEGORIES:
            self.assertEqual(ExpenseCategory.objects.filter(name__iexact=name).count(), 1, name)


class ExpenseDescriptionTests(TestCase):
    def serializer(self, words):
        category = ExpenseCategory.objects.create(name=f'Test {words}', kind='other')
        return ExpenseSerializer(data={
            'category': category.pk, 'amount': 10, 'expense_date': '2026-12-01',
            'description': ' '.join(['word'] * words),
        })

    def test_200_words_allowed(self):
        self.assertTrue(self.serializer(200).is_valid())

    def test_201_words_rejected(self):
        serializer = self.serializer(201)
        self.assertFalse(serializer.is_valid())
        self.assertIn('description', serializer.errors)


class AddSeveralFeesTests(APITestCase):
    url = '/api/payments/payments/'

    def setUp(self):
        user = User.objects.create_user('S-1', role='STUDENT')
        self.student = Student.objects.create(user=user, student_id='S-1')
        self.client.force_authenticate(User.objects.create_user('entry', role='COORDINATOR'))

    def entry(self, fee_type, amount):
        return {'student': self.student.pk, 'fee_type': fee_type, 'amount_paid': amount,
                'payment_date': '2026-12-01', 'payment_method': 'cash'}

    def test_saves_every_entry(self):
        response = self.client.post(
            self.url, [self.entry('semester_fee', 3000), self.entry('tuition', 2000)], format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            dict(Payment.objects.values_list('fee_type', 'amount_paid')),
            {'semester_fee': 3000, 'tuition': 2000})

    def test_one_bad_entry_saves_nothing(self):
        response = self.client.post(
            self.url, [self.entry('semester_fee', 3000), self.entry('tuition', 0)], format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Payment.objects.count(), 0)

    def test_empty_list_rejected(self):
        self.assertEqual(self.client.post(self.url, [], format='json').status_code, 400)

    def test_single_entry_still_works(self):
        response = self.client.post(self.url, self.entry('lab_fee', 100), format='json')
        self.assertEqual(response.status_code, 201)
