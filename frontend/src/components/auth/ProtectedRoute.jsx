import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import FullPageMessage from './FullPageMessage.jsx';
import NoAccess from './NoAccess.jsx';

// Only hides pages. The backend still checks every request.
export default function ProtectedRoute({ roles, children }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageMessage busy title="Signing you in…" />;
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <NoAccess />;
  return children ?? <Outlet />;
}
