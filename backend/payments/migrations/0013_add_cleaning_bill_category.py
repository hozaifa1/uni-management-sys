from django.db import migrations


def forwards(apps, schema_editor):
    ExpenseCategory = apps.get_model('payments', 'ExpenseCategory')
    if not ExpenseCategory.objects.filter(name__iexact='Cleaning Bill').exists():
        ExpenseCategory.objects.create(name='Cleaning Bill', kind='utility')


class Migration(migrations.Migration):

    dependencies = [
        ('payments', '0012_more_expense_categories'),
    ]

    # Kept on reverse: expenses may already use the category.
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
