import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router';

import Layout from '../components/Layout';
import Loading from '../components/Loading';
import LoginPage from '../features/auth/LoginPage';
import HomePage from '../features/home/HomePage';
import NotFoundPage from '../features/notFound/NotFoundPage';
import { GuestRoute, ProtectedRoute, RoleRoute } from './guards';
import { ROLE_PAGES } from './rolePages';

// Each of these pages is an own file. The browser loads it when the user opens the
// page, so a passenger never loads the pages of the staff. WHY not the pages above:
// nearly every visit starts with one of them.
const AdminPage = lazy(() => import('../features/admin/AdminPage'));
const FeedbackListPage = lazy(
  () => import('../features/admin/FeedbackListPage'),
);
const RegisterPage = lazy(() => import('../features/auth/RegisterPage'));
const VerifyEmailPage = lazy(() => import('../features/auth/VerifyEmailPage'));
const BookingPage = lazy(() => import('../features/booking/BookingPage'));
const CancelPage = lazy(() => import('../features/booking/CancelPage'));
const MyBookingsPage = lazy(() => import('../features/booking/MyBookingsPage'));
const SeatPage = lazy(() => import('../features/booking/SeatPage'));
const StandingPage = lazy(() => import('../features/booking/StandingPage'));
const UpgradePage = lazy(() => import('../features/booking/UpgradePage'));
const RefundPage = lazy(() => import('../features/counter/RefundPage'));
const SaleTicketPage = lazy(() => import('../features/counter/SaleTicketPage'));
const SellPage = lazy(() => import('../features/counter/SellPage'));
const TodayPage = lazy(() => import('../features/counter/TodayPage'));
const EmailPage = lazy(() => import('../features/email/EmailPage'));
const FeedbackPage = lazy(() => import('../features/feedback/FeedbackPage'));
const TestPaymentPage = lazy(
  () => import('../features/payment/TestPaymentPage'),
);
const ExtraCoachesPage = lazy(
  () => import('../features/organizer/ExtraCoachesPage'),
);
const HolidayTrainsPage = lazy(
  () => import('../features/organizer/HolidayTrainsPage'),
);
const ProfilePage = lazy(() => import('../features/profile/ProfilePage'));
const SearchPage = lazy(() => import('../features/search/SearchPage'));
const SmsPage = lazy(() => import('../features/sms/SmsPage'));
const TripsPage = lazy(() => import('../features/staff/TripsPage'));
const TicketPage = lazy(() => import('../features/ticket/TicketPage'));
const VerifyTicketPage = lazy(
  () => import('../features/ticket/VerifyTicketPage'),
);
const TrainInfoPage = lazy(() => import('../features/trains/TrainInfoPage'));
const CashPage = lazy(() => import('../features/tte/CashPage'));
const TrainListPage = lazy(() => import('../features/tte/TrainListPage'));
const TrainPage = lazy(() => import('../features/tte/TrainPage'));

/** The pages in the header of one role. */
const PAGES = {
  '/admin': <AdminPage />,
  '/admin/trips': <TripsPage area="admin" />,
  '/admin/feedback': <FeedbackListPage />,
  '/organizer': <ExtraCoachesPage />,
  '/organizer/holiday-trains': <HolidayTrainsPage />,
  '/organizer/trips': <TripsPage area="organizer" />,
  '/counter': <SellPage />,
  '/counter/refunds': <RefundPage />,
  '/counter/sales': <TodayPage />,
  '/tte': <TrainListPage />,
  '/tte/cash': <CashPage />,
};

/** The route table: which page belongs to which URL, and who may open it. */
export default function AppRoutes() {
  return (
    <Routes>
      {/* The page of "another company", so it has not our layout. */}
      <Route
        path="/test-payment/:tranId"
        element={
          <Suspense fallback={<Loading />}>
            <TestPaymentPage />
          </Suspense>
        }
      />
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="/trains/:number?" element={<TrainInfoPage />} />

        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/search" element={<SearchPage />} />
          <Route path="/trips/:tripId/seats" element={<SeatPage />} />
          <Route path="/trips/:tripId/standing" element={<StandingPage />} />
          <Route path="/bookings" element={<MyBookingsPage />} />
          <Route path="/bookings/:id" element={<BookingPage />} />
          <Route path="/bookings/:id/cancel" element={<CancelPage />} />
          <Route path="/bookings/:id/ticket" element={<TicketPage />} />
          <Route path="/bookings/:id/upgrade" element={<UpgradePage />} />
          <Route path="/bookings/:id/feedback" element={<FeedbackPage />} />
          <Route path="/verify-ticket" element={<VerifyTicketPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/sms" element={<SmsPage />} />
          <Route path="/email" element={<EmailPage />} />
          {/* The next steps of a sale. They have no link in the header. */}
          <Route element={<RoleRoute role="COUNTER_STAFF" />}>
            <Route path="/counter/search" element={<SearchPage />} />
            <Route path="/counter/trips/:tripId/seats" element={<SeatPage />} />
            <Route
              path="/counter/trips/:tripId/standing"
              element={<StandingPage />}
            />
            <Route path="/counter/sales/:id" element={<SaleTicketPage />} />
          </Route>
          <Route element={<RoleRoute role="TTE" />}>
            <Route path="/tte/trips/:tripId" element={<TrainPage />} />
          </Route>
          {Object.entries(ROLE_PAGES).map(([role, pages]) => (
            <Route key={role} element={<RoleRoute role={role} />}>
              {pages.map(({ path }) => (
                <Route key={path} path={path} element={PAGES[path]} />
              ))}
            </Route>
          ))}
        </Route>

        {/* "*" matches every URL that no other route matched. */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
