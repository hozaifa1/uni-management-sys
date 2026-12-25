import re

from rest_framework import serializers
from django.contrib.auth import authenticate
from django.db import transaction

from config.permissions import ADMIN, STUDENT, role_of

from .models import User, Student


class UserSerializer(serializers.ModelSerializer):
    """
    Serializer for User model - Read only for most fields
    """
    full_name = serializers.SerializerMethodField()
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'full_name', 'role', 'phone_number', 'address',
            'profile_picture', 'is_active', 'date_joined'
        ]
        read_only_fields = ['id', 'date_joined']
    
    def get_full_name(self, obj):
        return obj.get_full_name()


class AccountSerializer(UserSerializer):
    """
    A login as the admin's Users page sees and edits it.
    """
    has_student_profile = serializers.SerializerMethodField()

    class Meta(UserSerializer.Meta):
        fields = UserSerializer.Meta.fields + ['is_superuser', 'has_student_profile']
        read_only_fields = ['id', 'date_joined', 'is_superuser']

    def get_has_student_profile(self, obj):
        return hasattr(obj, 'student_profile')

    def validate(self, attrs):
        user = self.instance
        role = attrs.get('role', user.role)
        is_active = attrs.get('is_active', user.is_active)

        if role != user.role:
            if user.role == STUDENT and hasattr(user, 'student_profile'):
                raise serializers.ValidationError({
                    'role': 'This login belongs to a student record. '
                            'Create a separate login for staff work.',
                })
            if role == STUDENT and not hasattr(user, 'student_profile'):
                raise serializers.ValidationError({
                    'role': 'Students are added on the Students page, '
                            'so that they get a student record.',
                })

        if role != user.role or is_active != user.is_active:
            if user == self.context['request'].user:
                raise serializers.ValidationError(
                    'You cannot change your own role or deactivate yourself.')
            loses_admin = role_of(user) == ADMIN and (role != ADMIN or not is_active)
            if loses_admin and not User.active_admins().exclude(pk=user.pk).exists():
                raise serializers.ValidationError(
                    'This is the last active admin, so it must stay an active admin.')
        return attrs

    def update(self, instance, validated_data):
        if validated_data.get('role', instance.role) != instance.role:
            # These give full access whatever the role says.
            instance.is_staff = instance.is_superuser = False
        return super().update(instance, validated_data)


class NewPasswordSerializer(serializers.Serializer):
    """
    A password typed twice by an admin for another user
    """
    password = serializers.CharField(write_only=True, style={'input_type': 'password'})
    password_confirm = serializers.CharField(write_only=True, style={'input_type': 'password'})

    def validate(self, attrs):
        if attrs['password'] != attrs.pop('password_confirm'):
            raise serializers.ValidationError({'password': "The two passwords don't match."})
        return attrs


class UserCreateSerializer(serializers.ModelSerializer):
    """
    Serializer for creating staff logins with password
    """
    password = serializers.CharField(
        write_only=True,
        required=True,
        style={'input_type': 'password'}
    )
    password_confirm = serializers.CharField(
        write_only=True,
        required=True,
        style={'input_type': 'password'}
    )
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'password', 'password_confirm',
            'first_name', 'last_name', 'role', 'phone_number', 'address',
            'profile_picture'
        ]
        read_only_fields = ['id']
        extra_kwargs = {'role': {'required': True}}
    
    def validate_role(self, value):
        if value == STUDENT:
            raise serializers.ValidationError(
                'Students are added on the Students page, so that they get a student record.')
        return value
    
    def validate(self, attrs):
        if attrs['password'] != attrs.pop('password_confirm'):
            raise serializers.ValidationError({'password': "The two passwords don't match."})
        return attrs
    
    def create(self, validated_data):
        return User.objects.create_user(**validated_data)
    
    def to_representation(self, instance):
        return AccountSerializer(instance, context=self.context).data


class StudentSerializer(serializers.ModelSerializer):
    """
    Serializer for Student model with nested user data
    """
    user = UserSerializer(read_only=True)
    major_name = serializers.CharField(source='major.name', read_only=True, allow_null=True)
    
    class Meta:
        model = Student
        fields = [
            'id', 'user', 'student_id', 'date_of_birth',
            # New fields
            'roll_number', 'intake_batch',
            'total_program_fee', 'semester_fee', 'monthly_tuition_fee', 'fee_waiver',
            'registration_number', 'national_university_id', 'full_name',
            'national_id_number', 'course', 'intake',
            'major', 'major_name',
            # Family info
            'guardian_name', 'guardian_phone', 'guardian_yearly_income',
            'guardian_occupation',
            'father_name', 'father_phone', 'mother_name', 'mother_phone',
            # Academic info
            'admission_date', 'session', 'semester',
            'photo', 'blood_group',
            # Structured present address
            'present_address', 'present_house_no', 'present_road_vill',
            'present_police_station', 'present_post_office',
            'present_district', 'present_division',
            # Structured permanent address
            'permanent_address', 'permanent_house_no', 'permanent_road_vill',
            'permanent_police_station', 'permanent_post_office',
            'permanent_district', 'permanent_division',
            # SSC info
            'ssc_school', 'ssc_passing_year', 'ssc_group',
            'ssc_4th_subject', 'ssc_gpa', 'ssc_board',
            # HSC info
            'hsc_college', 'hsc_passing_year', 'hsc_group',
            'hsc_4th_subject', 'hsc_gpa', 'hsc_board',
            # Other
            'other_info', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'student_id', 'created_at', 'updated_at']


class OwnProfileSerializer(StudentSerializer):
    """
    What students get about themselves: no fees and no office notes
    """
    class Meta(StudentSerializer.Meta):
        fields = [
            field for field in StudentSerializer.Meta.fields if field not in (
                'total_program_fee', 'semester_fee', 'monthly_tuition_fee',
                'fee_waiver', 'other_info',
            )
        ]


PHONE_FIELDS = ('phone_number', 'father_phone', 'mother_phone', 'guardian_phone')


def clean_phones(data):
    """Copy of form data with 01712-345678 or +880 1712 345678 written as digits"""
    data = data.copy()
    for field in PHONE_FIELDS:
        if isinstance(data.get(field), str):
            data[field] = re.sub(r'[\s().-]', '', data[field])
    return data


class StudentCreateSerializer(serializers.ModelSerializer):
    """
    Serializer for creating students with user account
    """
    # User fields - username is now College ID
    username = serializers.CharField(write_only=True, max_length=150)
    email = serializers.EmailField(write_only=True, required=False, allow_blank=True)
    password = serializers.CharField(
        write_only=True,
        required=True,
        style={'input_type': 'password'}
    )
    # full_name replaces first_name and last_name
    full_name = serializers.CharField(write_only=False, required=False, allow_blank=True)
    first_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    last_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    phone_number = serializers.CharField(
        write_only=True, required=False, allow_blank=True,
        max_length=17, validators=[User.phone_regex])
    
    # Make numeric fields optional and allow null/blank
    ssc_passing_year = serializers.IntegerField(required=False, allow_null=True)
    hsc_passing_year = serializers.IntegerField(required=False, allow_null=True)
    guardian_yearly_income = serializers.DecimalField(max_digits=12, decimal_places=0, required=False, allow_null=True)
    ssc_gpa = serializers.DecimalField(max_digits=4, decimal_places=2, required=False, allow_null=True)
    hsc_gpa = serializers.DecimalField(max_digits=4, decimal_places=2, required=False, allow_null=True)
    
    class Meta:
        model = Student
        fields = [
            # User fields
            'username', 'email', 'password', 'first_name', 'last_name', 'phone_number',
            # Basic student info
            'date_of_birth', 'blood_group', 'photo',
            # New fields
            'roll_number', 'intake_batch',
            'total_program_fee', 'semester_fee', 'monthly_tuition_fee', 'fee_waiver',
            'registration_number', 'national_university_id', 'full_name',
            'national_id_number', 'course', 'intake', 'major',
            # Family info
            'guardian_name', 'guardian_phone', 'guardian_yearly_income',
            'guardian_occupation',
            'father_name', 'father_phone', 'mother_name', 'mother_phone',
            # Academic info
            'admission_date', 'session', 'semester',
            # Structured present address
            'present_address', 'present_house_no', 'present_road_vill',
            'present_police_station', 'present_post_office',
            'present_district', 'present_division',
            # Structured permanent address
            'permanent_address', 'permanent_house_no', 'permanent_road_vill',
            'permanent_police_station', 'permanent_post_office',
            'permanent_district', 'permanent_division',
            # SSC info
            'ssc_school', 'ssc_passing_year', 'ssc_group',
            'ssc_4th_subject', 'ssc_gpa', 'ssc_board',
            # HSC info
            'hsc_college', 'hsc_passing_year', 'hsc_group',
            'hsc_4th_subject', 'hsc_gpa', 'hsc_board',
            # Other
            'other_info'
        ]
    
    def validate_username(self, value):
        """Say who already has the College ID, so the admin can find them"""
        user = User.objects.select_related('student_profile').filter(username=value).first()
        if user is None:
            return value
        student = getattr(user, 'student_profile', None)
        if student is None:
            raise serializers.ValidationError(
                f'{value} is already used by a login on the Users page.', code='unique')
        message = (f'{value} already belongs to {student.full_name or user.get_full_name()} '
                   f'({student.course} {student.intake} intake).')
        if not user.is_active:
            message += (' The student is deactivated, so the ID stays taken. '
                        'An admin can activate the login again on the Users page.')
        raise serializers.ValidationError(message, code='unique')
    
    def to_internal_value(self, data):
        """Tidy phone numbers, and convert empty strings to None for numeric fields"""
        data = clean_phones(data)
        numeric_fields = ['ssc_passing_year', 'hsc_passing_year', 'guardian_yearly_income', 'ssc_gpa', 'hsc_gpa']
        for field in numeric_fields:
            if field in data and data[field] == '':
                data[field] = None
        return super().to_internal_value(data)
    
    @transaction.atomic
    def create(self, validated_data):
        """Create user and student profile together"""
        # Handle full_name - split into first_name and last_name if provided
        full_name = validated_data.pop('full_name', '') or ''
        first_name = validated_data.pop('first_name', '') or ''
        last_name = validated_data.pop('last_name', '') or ''
        
        # If full_name is provided but first/last names are not, split full_name
        if full_name and not first_name:
            name_parts = full_name.strip().split(' ', 1)
            first_name = name_parts[0]
            last_name = name_parts[1] if len(name_parts) > 1 else ''
        
        # Extract user data
        user_data = {
            'username': validated_data.pop('username'),
            'email': validated_data.pop('email', '') or '',
            'first_name': first_name,
            'last_name': last_name,
            'role': 'STUDENT',
            'phone_number': validated_data.pop('phone_number', '') or ''
        }
        password = validated_data.pop('password')
        
        # Store full_name in student profile
        validated_data['full_name'] = full_name or f"{first_name} {last_name}".strip()
        
        # Create user
        user = User.objects.create(**user_data)
        user.set_password(password)
        user.save()
        
        # Create student profile
        student = Student.objects.create(user=user, **validated_data)
        
        return student


class StudentUpdateSerializer(serializers.ModelSerializer):
    """
    Serializer for updating student profile (PATCH requests)
    """
    # Make numeric fields optional and allow null/blank
    ssc_passing_year = serializers.IntegerField(required=False, allow_null=True)
    hsc_passing_year = serializers.IntegerField(required=False, allow_null=True)
    guardian_yearly_income = serializers.DecimalField(max_digits=12, decimal_places=0, required=False, allow_null=True)
    ssc_gpa = serializers.DecimalField(max_digits=4, decimal_places=2, required=False, allow_null=True)
    hsc_gpa = serializers.DecimalField(max_digits=4, decimal_places=2, required=False, allow_null=True)
    
    class Meta:
        model = Student
        fields = [
            # Basic student info
            'date_of_birth', 'blood_group', 'photo',
            # New fields
            'roll_number', 'intake_batch',
            'total_program_fee', 'semester_fee', 'monthly_tuition_fee', 'fee_waiver',
            'registration_number', 'national_university_id', 'full_name',
            'national_id_number', 'course', 'intake',
            'major',
            # Family info
            'guardian_name', 'guardian_phone', 'guardian_yearly_income',
            'guardian_occupation',
            'father_name', 'father_phone', 'mother_name', 'mother_phone',
            # Academic info
            'admission_date', 'session', 'semester',
            # Structured present address
            'present_address', 'present_house_no', 'present_road_vill',
            'present_police_station', 'present_post_office',
            'present_district', 'present_division',
            # Structured permanent address
            'permanent_address', 'permanent_house_no', 'permanent_road_vill',
            'permanent_police_station', 'permanent_post_office',
            'permanent_district', 'permanent_division',
            # SSC info
            'ssc_school', 'ssc_passing_year', 'ssc_group',
            'ssc_4th_subject', 'ssc_gpa', 'ssc_board',
            # HSC info
            'hsc_college', 'hsc_passing_year', 'hsc_group',
            'hsc_4th_subject', 'hsc_gpa', 'hsc_board',
            # Other
            'other_info'
        ]
    
    def to_internal_value(self, data):
        """Tidy phone numbers, and convert empty strings to None for numeric fields"""
        data = clean_phones(data)
        numeric_fields = ['ssc_passing_year', 'hsc_passing_year', 'guardian_yearly_income', 'ssc_gpa', 'hsc_gpa']
        for field in numeric_fields:
            if field in data and data[field] == '':
                data[field] = None
        return super().to_internal_value(data)


class WelcomeEmailSerializer(serializers.Serializer):
    """
    The password to email. It must be the student's real one, because only a
    scrambled copy is stored.
    """
    password = serializers.CharField(write_only=True, style={'input_type': 'password'})
    
    def validate_password(self, value):
        if not self.context['student'].user.check_password(value):
            raise serializers.ValidationError("This is not the student's current password.")
        return value


class LoginSerializer(serializers.Serializer):
    """
    Serializer for user login
    """
    username = serializers.CharField()
    password = serializers.CharField(
        write_only=True,
        style={'input_type': 'password'}
    )
    
    def validate(self, attrs):
        """Validate credentials"""
        username = attrs.get('username')
        password = attrs.get('password')
        
        if username and password:
            user = authenticate(
                request=self.context.get('request'),
                username=username,
                password=password
            )
            
            if not user:
                raise serializers.ValidationError(
                    'Unable to log in with provided credentials.',
                    code='authorization'
                )
            
            if not user.is_active:
                raise serializers.ValidationError(
                    'User account is disabled.',
                    code='authorization'
                )
        else:
            raise serializers.ValidationError(
                'Must include "username" and "password".',
                code='authorization'
            )
        
        attrs['user'] = user
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    """
    Serializer for password change
    """
    old_password = serializers.CharField(
        required=True,
        write_only=True,
        style={'input_type': 'password'}
    )
    new_password = serializers.CharField(
        required=True,
        write_only=True,
        style={'input_type': 'password'}
    )
    new_password_confirm = serializers.CharField(
        required=True,
        write_only=True,
        style={'input_type': 'password'}
    )
    
    def validate(self, attrs):
        """Validate passwords"""
        if attrs['new_password'] != attrs['new_password_confirm']:
            raise serializers.ValidationError({
                "new_password": "Password fields didn't match."
            })
        return attrs
    
    def validate_old_password(self, value):
        """Validate old password"""
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('Old password is incorrect.')
        return value






