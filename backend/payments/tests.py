from importlib import import_module

from django.apps import apps
from django.test import TestCase

from .models import Expense, ExpenseCategory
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
