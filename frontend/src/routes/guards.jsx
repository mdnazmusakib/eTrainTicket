import { Navigate, Outlet, useLocation } from 'react-router';

import { useAuth } from '../context/AuthContext';
import PageHeading from '../components/PageHeading';

// These guards only make the pages comfortable. A user can change any code in the
// browser, so the real protection is in the backend (R1.7).

function Loading() {
  return <p role="status">Loading...</p>;
}

/**
 * Pages for logged-in users. Others go to the login page and come back later,
 * also to the same search.
 */
export function ProtectedRoute() {
  const { status } = useAuth();
  const { pathname, search } = useLocation();

  if (status === 'loading') {
    return <Loading />;
  }

  return status === 'loggedIn' ? (
    <Outlet />
  ) : (
    <Navigate to="/login" state={{ from: pathname + search }} replace />
  );
}

/** Login and register: a logged-in user does not need them. */
export function GuestRoute() {
  const { status, user } = useAuth();
  const { state } = useLocation();

  if (status === 'loading') {
    return <Loading />;
  }
  if (status === 'guest') {
    return <Outlet />;
  }

  const firstPage = user.isVerified ? '/' : '/verify-email';
  return <Navigate to={state?.from ?? firstPage} replace />;
}

/**
 * Pages for one role. Use it inside ProtectedRoute.
 *
 * @param {{ role: string }} props
 */
export function RoleRoute({ role }) {
  const { user } = useAuth();

  return user.role === role ? (
    <Outlet />
  ) : (
    <>
      <PageHeading>No access</PageHeading>
      <p className="mt-2">Your account is not allowed to open this page.</p>
    </>
  );
}
