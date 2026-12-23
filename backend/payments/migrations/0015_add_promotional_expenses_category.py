from django.db import migrations


def forwards(apps, schema_editor):
    ExpenseCategory = apps.get_model('payments', 'ExpenseCategory')
    if not ExpenseCategory.objects.filter(name__iexact='Promotional Expenses').exists():
        ExpenseCategory.objects.create(name='Promotional Expenses', kind='other')


class Migration(migrations.Migration):

    dependencies = [
        ('payments', '0014_payment_counts_toward_dues'),
    ]

    # Kept on reverse: expenses may already use the category.
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
