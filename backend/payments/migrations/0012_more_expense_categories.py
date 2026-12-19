from django.db import migrations, models


NEW_CATEGORIES = [
    ('Stationery', 'other'),
    ('Miscellaneous', 'other'),
    ('Others', 'other'),
    ('Newspaper Bill', 'other'),
    ('Telephone Bill', 'utility'),
    ('Development Expenses', 'development'),
    ('NU Exam Fees', 'exam'),
    ('NU Center Fees', 'exam'),
]


def forwards(apps, schema_editor):
    ExpenseCategory = apps.get_model('payments', 'ExpenseCategory')

    # Rename in place so expenses already recorded under Food stay attached.
    if not ExpenseCategory.objects.filter(name__iexact='Entertainment').exists():
        ExpenseCategory.objects.filter(name='Food').update(name='Entertainment')
    ExpenseCategory.objects.filter(kind='food').update(kind='entertainment')

    for name, kind in NEW_CATEGORIES:
        if not ExpenseCategory.objects.filter(name__iexact=name).exists():
            ExpenseCategory.objects.create(name=name, kind=kind)


def backwards(apps, schema_editor):
    # The added categories are kept: expenses may already use them.
    ExpenseCategory = apps.get_model('payments', 'ExpenseCategory')
    ExpenseCategory.objects.filter(name='Entertainment').update(name='Food')
    ExpenseCategory.objects.filter(kind='entertainment').update(kind='food')
    ExpenseCategory.objects.filter(kind__in=['exam', 'development']).update(kind='other')


class Migration(migrations.Migration):

    dependencies = [
        ('payments', '0011_add_improvement_fee_type'),
    ]

    operations = [
        migrations.AlterField(
            model_name='expensecategory',
            name='kind',
            field=models.CharField(choices=[('salary', 'Salary'), ('rent', 'Rent'), ('utility', 'Utility'), ('entertainment', 'Entertainment'), ('conveyance', 'Conveyance'), ('maintenance', 'Maintenance'), ('exam', 'Exam'), ('development', 'Development'), ('other', 'Other')], default='other', max_length=20),
        ),
        migrations.RunPython(forwards, backwards),
    ]
