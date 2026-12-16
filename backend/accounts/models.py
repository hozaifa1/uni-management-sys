from django.db import models
from django.contrib.auth.models import AbstractUser
from django.core.validators import RegexValidator


class User(AbstractUser):
    """
    Custom User model extending Django's AbstractUser.
    The role decides what a user may do; see config/permissions.py.
    """
    
    ROLE_CHOICES = [
        ('ADMIN', 'Admin'),
        ('COORDINATOR', 'Coordinator'),
        ('TEACHER', 'Teacher'),
        ('STUDENT', 'Student'),
    ]

    role = models.CharField(
        max_length=15,
        choices=ROLE_CHOICES,
        default='STUDENT',
        help_text='User role in the system'
    )
    
    phone_regex = RegexValidator(
        regex=r'^\+?1?\d{9,15}$',
        message="Phone number must be entered in the format: '+999999999'. Up to 15 digits allowed."
    )
    phone_number = models.CharField(
        validators=[phone_regex],
        max_length=17,
        blank=True,
        null=True,
        help_text='Contact phone number'
    )
    
    address = models.TextField(
        blank=True,
        null=True,
        help_text='Full address'
    )
    
    profile_picture = models.ImageField(
        upload_to='profiles/',
        blank=True,
        null=True,
        help_text='User profile picture'
    )
    
    is_active = models.BooleanField(
        default=True,
        help_text='Designates whether this user should be treated as active.'
    )
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-created_at']
        verbose_name = 'User'
        verbose_name_plural = 'Users'
    
    def __str__(self):
        return f"{self.get_full_name() or self.username} ({self.get_role_display()})"
    
    @classmethod
    def active_admins(cls):
        return cls.objects.filter(
            models.Q(role='ADMIN') | models.Q(is_superuser=True), is_active=True,
        )
    
    def get_full_name(self):
        """Return the first_name plus the last_name, with a space in between."""
        full_name = f"{self.first_name} {self.last_name}".strip()
        return full_name or self.username


class Student(models.Model):
    """
    Student profile model linked to User model.
    Stores additional student-specific information.
    """
    
    BLOOD_GROUP_CHOICES = [
        ('A+', 'A+'),
        ('A-', 'A-'),
        ('B+', 'B+'),
        ('B-', 'B-'),
        ('AB+', 'AB+'),
        ('AB-', 'AB-'),
        ('O+', 'O+'),
        ('O-', 'O-'),
    ]

    SEMESTER_CHOICES = [
        ('1st', '1st'),
        ('2nd', '2nd'),
        ('3rd', '3rd'),
        ('4th', '4th'),
        ('5th', '5th'),
        ('6th', '6th'),
        ('7th', '7th'),
        ('8th', '8th'),
    ]

    BOARD_CHOICES = [
        ('dhaka', 'Dhaka'),
        ('chittagong', 'Chittagong'),
        ('rajshahi', 'Rajshahi'),
        ('comilla', 'Comilla'),
        ('jessore', 'Jessore'),
        ('sylhet', 'Sylhet'),
        ('dinajpur', 'Dinajpur'),
        ('barishal', 'Barishal'),
        ('mymensingh', 'Mymensingh'),
        ('technical', 'Technical'),
        ('madrasah', 'Madrasah'),
    ]

    COURSE_CHOICES = [
        ('BBA', 'BBA'),
        ('MBA', 'MBA'),
        ('CSE', 'CSE'),
        ('THM', 'THM'),
    ]

    INTAKE_CHOICES = [
        ('1st', '1st'),
        ('2nd', '2nd'),
        ('7th', '7th'),
        ('8th', '8th'),
        ('9th', '9th'),
        ('10th', '10th'),
        ('11th', '11th'),
        ('12th', '12th'),
        ('13th', '13th'),
        ('14th', '14th'),
        ('15th', '15th'),
        ('16th', '16th'),
        ('17th', '17th'),
        ('17th-SW', '17th-SW'),
        ('18th', '18th'),
        ('19th', '19th'),
        ('20th', '20th'),
    ]
    
    user = models.OneToOneField(
        'User',
        on_delete=models.CASCADE,
        related_name='student_profile',
        help_text='Link to User account'
    )
    
    student_id = models.CharField(
        max_length=20,
        unique=True,
        editable=False,
        help_text='Auto-generated student ID'
    )

    roll_number = models.CharField(
        max_length=20,
        blank=True,
        null=True,
        db_index=True,
        help_text='College roll number (from admission records)'
    )

    intake_batch = models.CharField(
        max_length=20,
        blank=True,
        null=True,
        db_index=True,
        help_text='Intake batch label as recorded in source data (e.g. "14th", "17th-SW")'
    )

    total_program_fee = models.DecimalField(
        max_digits=12,
        decimal_places=0,
        default=0,
        help_text='Total tuition fee for the whole program (Tk)'
    )

    semester_fee = models.DecimalField(
        max_digits=10,
        decimal_places=0,
        default=0,
        help_text='Fee per semester form-fillup (Tk)'
    )

    monthly_tuition_fee = models.DecimalField(
        max_digits=10,
        decimal_places=0,
        default=0,
        help_text='Monthly tuition fee (Tk)'
    )

    fee_waiver = models.DecimalField(
        max_digits=10,
        decimal_places=0,
        default=0,
        help_text='Total fee waiver granted (Tk)'
    )

    registration_number = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text='Registration number'
    )

    national_university_id = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text='National University ID'
    )

    full_name = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text='Full name of the student'
    )

    national_id_number = models.CharField(
        max_length=20,
        blank=True,
        null=True,
        help_text='National ID number (optional)'
    )

    course = models.CharField(
        max_length=10,
        choices=COURSE_CHOICES,
        default='BBA',
        help_text='Course (BBA, MBA, CSE, THM)'
    )

    intake = models.CharField(
        max_length=10,
        choices=INTAKE_CHOICES,
        default='15th',
        help_text='Intake number'
    )
    
    date_of_birth = models.DateField(
        blank=True,
        null=True,
        help_text='Student date of birth'
    )
    
    guardian_name = models.CharField(
        max_length=200,
        blank=True,
        null=True,
        help_text="Guardian's full name"
    )
    
    guardian_phone = models.CharField(
        validators=[User.phone_regex],
        max_length=17,
        blank=True,
        null=True,
        help_text="Guardian's contact number"
    )

    father_name = models.CharField(
        max_length=200,
        blank=True,
        null=True,
        help_text="Father's full name"
    )
    father_phone = models.CharField(
        validators=[User.phone_regex],
        max_length=17,
        blank=True,
        null=True,
        help_text="Father's contact number"
    )
    mother_name = models.CharField(
        max_length=200,
        blank=True,
        null=True,
        help_text="Mother's full name"
    )
    mother_phone = models.CharField(
        validators=[User.phone_regex],
        max_length=17,
        blank=True,
        null=True,
        help_text="Mother's contact number"
    )

    guardian_yearly_income = models.DecimalField(
        max_digits=12,
        decimal_places=0,
        blank=True,
        null=True,
        help_text="Guardian's yearly income"
    )

    guardian_occupation = models.CharField(
        max_length=200,
        blank=True,
        null=True,
        help_text="Guardian's occupation"
    )
    
    admission_date = models.DateField(
        blank=True,
        null=True,
        help_text='Date of admission'
    )

    session = models.CharField(
        max_length=50,
        default='2024-2025',
        help_text='Academic session (e.g., 2023-2024)'
    )

    semester = models.CharField(
        max_length=10,
        choices=SEMESTER_CHOICES,
        default='1st',
        help_text='Current semester'
    )
    
    major = models.ForeignKey(
        'academics.MajorMinorOption',
        on_delete=models.SET_NULL,
        related_name='students',
        null=True,
        blank=True,
        help_text='Selected major (for BBA/MBA students in 7th+ semester)'
    )
    
    major_locked = models.BooleanField(
        default=False,
        help_text='Whether the major selection is locked (cannot be changed)'
    )
    
    photo = models.ImageField(
        upload_to='students/photos/',
        blank=True,
        null=True,
        help_text='Student photograph'
    )
    
    blood_group = models.CharField(
        max_length=3,
        choices=BLOOD_GROUP_CHOICES,
        blank=True,
        null=True,
        help_text='Blood group'
    )
    
    present_address = models.TextField(
        blank=True,
        null=True,
        help_text='Current residential address'
    )
    
    permanent_address = models.TextField(
        blank=True,
        null=True,
        help_text='Permanent residential address'
    )

    # Structured present address fields
    present_house_no = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text='Present address - house number'
    )
    present_road_vill = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Present address - road or village'
    )
    present_police_station = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Present address - police station'
    )
    present_post_office = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Present address - post office'
    )
    present_district = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Present address - district'
    )
    present_division = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Present address - division'
    )

    # Structured permanent address fields
    permanent_house_no = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text='Permanent address - house number'
    )
    permanent_road_vill = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Permanent address - road or village'
    )
    permanent_police_station = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Permanent address - police station'
    )
    permanent_post_office = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Permanent address - post office'
    )
    permanent_district = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Permanent address - district'
    )
    permanent_division = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='Permanent address - division'
    )

    # SSC academic information
    ssc_school = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text='SSC school name'
    )
    ssc_passing_year = models.PositiveIntegerField(
        blank=True,
        null=True,
        help_text='SSC passing year'
    )
    ssc_group = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text='SSC group (Science, Commerce, Arts)'
    )
    ssc_4th_subject = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='SSC 4th subject'
    )
    ssc_gpa = models.DecimalField(
        max_digits=4,
        decimal_places=2,
        blank=True,
        null=True,
        help_text='SSC GPA'
    )

    ssc_board = models.CharField(
        max_length=20,
        choices=BOARD_CHOICES,
        blank=True,
        null=True,
        help_text='SSC Board'
    )

    # HSC academic information
    hsc_college = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text='HSC college name'
    )
    hsc_passing_year = models.PositiveIntegerField(
        blank=True,
        null=True,
        help_text='HSC passing year'
    )
    hsc_group = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text='HSC group (Science, Commerce, Arts)'
    )
    hsc_4th_subject = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text='HSC 4th subject'
    )
    hsc_gpa = models.DecimalField(
        max_digits=4,
        decimal_places=2,
        blank=True,
        null=True,
        help_text='HSC GPA'
    )

    hsc_board = models.CharField(
        max_length=20,
        choices=BOARD_CHOICES,
        blank=True,
        null=True,
        help_text='HSC Board'
    )

    other_info = models.TextField(
        blank=True,
        null=True,
        help_text='Other information from admission form'
    )
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-admission_date']
        verbose_name = 'Student'
        verbose_name_plural = 'Students'
        indexes = [
            models.Index(fields=['course']),
            models.Index(fields=['intake']),
            models.Index(fields=['semester']),
            models.Index(fields=['session']),
            models.Index(fields=['course', 'intake', 'semester', 'session']),
            models.Index(fields=['student_id']),
        ]
    
    def __str__(self):
        return f"{self.student_id} - {self.user.get_full_name()}"
    
    def save(self, *args, **kwargs):
        """Auto-generate student_id if not exists"""
        if not self.student_id:
            # Get the last student ID
            from datetime import datetime
            year = datetime.now().year
            last_student = Student.objects.filter(
                student_id__startswith=f'STU{year}'
            ).order_by('student_id').last()
            
            if last_student:
                # Extract the number and increment
                last_number = int(last_student.student_id[-3:])
                new_number = last_number + 1
            else:
                new_number = 1
            
            self.student_id = f'STU{year}{new_number:03d}'
        
        super().save(*args, **kwargs)
