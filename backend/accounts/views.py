from rest_framework import viewsets, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework_simplejwt.tokens import RefreshToken, TokenError
from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction
from django.db.models import Case, When

from config.permissions import (
    COORDINATOR, STUDENT, TEACHER, IsAdmin, OwnRecordsMixin, RolePermission, role_of,
)

from reports.student import accounts_report, attendance_report

from .emails import send_welcome_email
from .models import User, Student
from .serializers import (
    AccountSerializer, NewPasswordSerializer, UserSerializer, UserCreateSerializer, StudentSerializer,
    StudentCreateSerializer, StudentUpdateSerializer, LoginSerializer, ChangePasswordSerializer,
    OwnProfileSerializer, WelcomeEmailSerializer
)


class UserViewSet(viewsets.ModelViewSet):
    """
    Logins and roles. Admins only, apart from 'me' and 'change_password'.
    """
    queryset = User.objects.select_related('student_profile').all()
    permission_classes = [IsAdmin]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['role', 'is_active']
    search_fields = ['username', 'email', 'first_name', 'last_name', 'phone_number']
    ordering_fields = ['date_joined', 'username']
    # Staff first, or they would be lost behind hundreds of students.
    ordering = [Case(When(role='STUDENT', then=1), default=0), 'role', 'username']
    
    def get_serializer_class(self):
        if self.action == 'create':
            return UserCreateSerializer
        return AccountSerializer
    
    def get_object(self):
        account = super().get_object()
        if (
            self.request.method != 'GET'
            and account.is_superuser and not self.request.user.is_superuser
        ):
            raise PermissionDenied('Only the main administrator can change this account.')
        return account
    
    @transaction.atomic
    def update(self, request, *args, **kwargs):
        # Lock the admins, so two of them cannot demote each other at once.
        list(User.active_admins().order_by('pk').select_for_update())
        return super().update(request, *args, **kwargs)
    
    def perform_destroy(self, instance):
        if instance == self.request.user:
            raise ValidationError({'detail': 'You cannot delete your own account.'})
        if hasattr(instance, 'student_profile'):
            raise ValidationError({'detail': 'Remove students on the Students page.'})
        instance.delete()
    
    @action(detail=True, methods=['post'])
    def reset_password(self, request, pk=None):
        """Set a new password for a user, who is then signed out everywhere."""
        account = self.get_object()
        serializer = NewPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        account.set_password(serializer.validated_data['password'])
        account.save(update_fields=['password', 'updated_at'])
        return Response({'message': 'Password changed.'})
    
    @action(detail=False, methods=['get'], permission_classes=[IsAuthenticated])
    def me(self, request):
        """Get current user profile"""
        serializer = self.get_serializer(request.user)
        return Response(serializer.data)
    
    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated])
    def change_password(self, request):
        """Change user password"""
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={'request': request}
        )
        
        if serializer.is_valid():
            # Set new password
            request.user.set_password(serializer.validated_data['new_password'])
            request.user.save()
            
            return Response({
                'message': 'Password changed successfully.'
            }, status=status.HTTP_200_OK)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class StudentViewSet(OwnRecordsMixin, viewsets.ModelViewSet):
    """
    ViewSet for Student model CRUD operations
    """
    queryset = Student.objects.select_related('user').all()
    permission_classes = [RolePermission]
    read_roles = (COORDINATOR, TEACHER)
    add_roles = (COORDINATOR,)
    add_actions = ('send_welcome_email',)
    student_actions = ('list', 'retrieve', 'profile', 'accounts_report', 'attendance_report')
    owner_lookup = 'user'
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['course', 'intake', 'semester', 'session', 'blood_group', 'admission_date', 'user']
    search_fields = [
        'student_id', 'user__username', 'user__first_name',
        'user__last_name', 'user__email', 'guardian_name'
    ]
    ordering_fields = ['admission_date', 'student_id']
    ordering = ['-admission_date']
    
    def get_serializer_class(self):
        if self.action == 'create':
            return StudentCreateSerializer
        if self.action in ['update', 'partial_update']:
            return StudentUpdateSerializer
        if role_of(self.request.user) == STUDENT:
            return OwnProfileSerializer
        return StudentSerializer
    
    def create(self, request, *args, **kwargs):
        """Add a student. The id lets the page send the welcome email next."""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        student = serializer.save()
        return Response({**serializer.data, 'id': student.pk}, status=status.HTTP_201_CREATED)
    
    @action(detail=True, methods=['post'])
    def send_welcome_email(self, request, pk=None):
        """Email a student their College ID and password"""
        student = self.get_object()
        serializer = WelcomeEmailSerializer(data=request.data, context={'student': student})
        serializer.is_valid(raise_exception=True)
        return Response({
            'welcome_email': send_welcome_email(student, serializer.validated_data['password']),
        })
    
    def destroy(self, request, *args, **kwargs):
        """
        Safely remove a student.

        Students with any history (payments, results, attendance) are
        DEACTIVATED instead of hard-deleted so their records cannot vanish.
        Only fully-empty student profiles can be hard-deleted.
        """
        student = self.get_object()
        user = student.user

        has_payments = student.payments.exists()
        has_results = student.results.exists()
        has_attendance = student.attendances.exists()
        has_history = has_payments or has_results or has_attendance

        if has_history:
            with transaction.atomic():
                user.is_active = False
                user.save(update_fields=['is_active', 'updated_at'])
            return Response(
                {
                    'message': (
                        'Student has historical records and was deactivated '
                        'instead of deleted to preserve data integrity.'
                    ),
                    'deactivated': True,
                    'has_payments': has_payments,
                    'has_results': has_results,
                    'has_attendance': has_attendance,
                },
                status=status.HTTP_200_OK,
            )

        with transaction.atomic():
            user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    
    @action(detail=True, methods=['get'])
    def profile(self, request, pk=None):
        """Get complete student profile with payments"""
        student = self.get_object()
        serializer = self.get_serializer(student)
        
        # Add additional data
        data = serializer.data
        if role_of(request.user) != STUDENT:
            data['payments_count'] = student.payments.count()
        
        return Response(data)
    
    @action(detail=True, methods=['get'])
    def accounts_report(self, request, pk=None):
        """Dues and payments of one student; students may only open their own"""
        return Response(accounts_report(self.get_object()))
    
    @action(detail=True, methods=['get'])
    def attendance_report(self, request, pk=None):
        """Attendance of one student; students may only open their own"""
        return Response(attendance_report(self.get_object()))


class LoginView(viewsets.ViewSet):
    """
    ViewSet for user authentication
    """
    permission_classes = [AllowAny]
    
    @action(detail=False, methods=['post'])
    def login(self, request):
        """User login with JWT token generation"""
        serializer = LoginSerializer(data=request.data, context={'request': request})
        
        if serializer.is_valid():
            user = serializer.validated_data['user']
            
            # Generate JWT tokens
            refresh = RefreshToken.for_user(user)
            
            return Response({
                'refresh': str(refresh),
                'access': str(refresh.access_token),
                'user': UserSerializer(user).data
            }, status=status.HTTP_200_OK)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated])
    def logout(self, request):
        """
        Logout — blacklist the supplied refresh token so it can't be reused.

        Expects {"refresh": "<token>"} in the body.
        """
        refresh_token = request.data.get('refresh')
        if not refresh_token:
            return Response(
                {'detail': 'refresh token required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except TokenError as exc:
            return Response(
                {'detail': f'Invalid or expired token: {exc}'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(
            {'message': 'Logged out successfully.'},
            status=status.HTTP_200_OK,
        )
