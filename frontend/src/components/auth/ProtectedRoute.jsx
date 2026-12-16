import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { roleOf } from '../../utils/roles';

const ProtectedRoute = ({ children, allowedRoles = [] }) => {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Check role-based access if roles are specified
  if (allowedRoles.length > 0 && !allowedRoles.includes(roleOf(user))) {
    // Every role can open /home, so this never redirects in a circle.
    return <Navigate to="/home" replace />;
  }

  return children;
};

export default ProtectedRoute;

