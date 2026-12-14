import { Route, Routes } from 'react-router';

import Layout from '../components/Layout';
import LoginPage from '../features/auth/LoginPage';
import RegisterPage from '../features/auth/RegisterPage';
import VerifyEmailPage from '../features/auth/VerifyEmailPage';
import HomePage from '../features/home/HomePage';
import NotFoundPage from '../features/notFound/NotFoundPage';
import ComingSoonPage from '../features/staff/ComingSoonPage';
import { STAFF_PORTALS } from '../features/staff/staffPortals';
import { GuestRoute, ProtectedRoute, RoleRoute } from './guards';

/** The route table: which page belongs to which URL, and who may open it. */
export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />

        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          {Object.entries(STAFF_PORTALS).map(([role, { path, title }]) => (
            <Route key={role} element={<RoleRoute role={role} />}>
              <Route path={path} element={<ComingSoonPage title={title} />} />
            </Route>
          ))}
        </Route>

        {/* "*" matches every URL that no other route matched. */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
