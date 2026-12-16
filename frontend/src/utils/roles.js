// What each role sees in the interface. The server enforces the same rules in
// backend/config/permissions.py, so hiding a button here is only a convenience.

export const ROLE_LABELS = {
  ADMIN: 'Admin',
  COORDINATOR: 'Coordinator (data entry)',
  TEACHER: 'Teacher',
  STUDENT: 'Student',
};

export const ROLE_DESCRIPTIONS = {
  ADMIN: 'Can do everything, including managing users.',
  COORDINATOR: 'Can view and add records, but never edit or delete them.',
  TEACHER: 'Can view students and reports, and add, edit and delete results and attendance.',
  STUDENT: 'Can only view their own profile, payments, results and attendance.',
};

export const roleOf = (user) => (user?.is_superuser ? 'ADMIN' : user?.role || 'STUDENT');

const hasRole = (...roles) => (user) => roles.includes(roleOf(user));

// Students, payments and expenses.
export const canAddRecords = hasRole('ADMIN', 'COORDINATOR');
export const canEditRecords = hasRole('ADMIN');

// Results and attendance, which teachers also correct.
export const canCorrectMarks = hasRole('ADMIN', 'TEACHER');
