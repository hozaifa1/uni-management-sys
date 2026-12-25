"""Emails sent to students."""
import logging
from email.mime.image import MIMEImage
from pathlib import Path

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string

logger = logging.getLogger(__name__)

CREST = Path(__file__).parent / 'templates' / 'accounts' / 'igmis-crest-email.png'


def build_welcome_email(student, password):
    context = {
        'student': student,
        'name': student.full_name or student.user.get_full_name(),
        'college_id': student.user.username,
        'password': password,
        'lms_url': settings.LMS_URL,
        'contact_email': settings.EMAIL_REPLY_TO,
    }
    message = EmailMultiAlternatives(
        subject='Welcome to IGMIS - your LMS login details',
        body=render_to_string('accounts/welcome_email.txt', context),
        to=[student.user.email],
        reply_to=[settings.EMAIL_REPLY_TO],
    )
    message.attach_alternative(render_to_string('accounts/welcome_email.html', context), 'text/html')
    # Carried inside the email, so it shows without loading remote images.
    message.mixed_subtype = 'related'
    crest = MIMEImage(CREST.read_bytes())
    crest.add_header('Content-ID', '<igmis-crest>')
    crest.add_header('Content-Disposition', 'inline', filename='igmis-logo.png')
    message.attach(crest)
    return message


def send_welcome_email(student, password):
    """
    Email a new student their login. Returns what happened:
    'sent', 'no_address', 'not_set_up' or 'failed'.
    """
    if not student.user.email:
        return 'no_address'
    if not (settings.EMAIL_HOST_USER and settings.EMAIL_HOST_PASSWORD):
        return 'not_set_up'
    try:
        build_welcome_email(student, password).send()
    except Exception:
        logger.exception('Welcome email failed for student %s', student.pk)
        return 'failed'
    return 'sent'
