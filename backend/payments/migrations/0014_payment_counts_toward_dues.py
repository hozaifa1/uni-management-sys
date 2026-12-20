from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('payments', '0013_add_cleaning_bill_category'),
    ]

    operations = [
        migrations.AddField(
            model_name='payment',
            name='counts_toward_dues',
            field=models.BooleanField(
                db_default=False,
                default=False,
                help_text='Add this payment to the received total of its semester',
            ),
        ),
    ]
