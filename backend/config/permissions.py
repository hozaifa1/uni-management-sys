"""
Who may do what. ADMIN may do everything; every viewset names the other roles.

accounts/test_roles.py holds the full table of actions and roles.
"""

from rest_framework.permissions import BasePermission, SAFE_METHODS

ADMIN = 'ADMIN'
COORDINATOR = 'COORDINATOR'  # data entry: may view and add, never edit or delete
TEACHER = 'TEACHER'
STUDENT = 'STUDENT'


def role_of(user):
    """The user's role, '' when signed out. Superusers count as admins."""
    if not (user and user.is_authenticated):
        return ''
    return ADMIN if user.is_superuser else user.role


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        return role_of(request.user) == ADMIN


class IsStaffRole(BasePermission):
    """Admins, coordinators and teachers. Student accounts are refused."""

    def has_permission(self, request, view):
        return role_of(request.user) in (ADMIN, COORDINATOR, TEACHER)


class RolePermission(BasePermission):
    """
    Reads these attributes from the viewset (admins need no entry):

    read_roles      staff roles that may view every record
    add_roles       roles that may add records
    change_roles    roles that may edit and delete records
    add_actions     extra POST actions that only add; any other POST action
                    counts as a change
    student_actions read actions open to students. Where they return personal
                    records, the viewset must use OwnRecordsMixin.
    """

    def has_permission(self, request, view):
        role = role_of(request.user)
        if role in ('', ADMIN):
            return role == ADMIN
        if request.method in SAFE_METHODS:
            if role == STUDENT:
                return view.action in getattr(view, 'student_actions', ())
            return role in view.read_roles
        if request.method == 'POST' and view.action in (
            'create', *getattr(view, 'add_actions', ()),
        ):
            return role in view.add_roles
        return role in getattr(view, 'change_roles', ())


class OwnRecordsMixin:
    """Limits student accounts to records that belong to them."""

    owner_lookup = 'student__user'

    def get_queryset(self):
        queryset = super().get_queryset()
        if role_of(self.request.user) in (ADMIN, COORDINATOR, TEACHER):
            return queryset
        return queryset.filter(**{self.owner_lookup: self.request.user})
