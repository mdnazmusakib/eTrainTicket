import { Route, Routes } from 'react-router';

import Layout from '../components/Layout';
import AdminPage from '../features/admin/AdminPage';
import FeedbackListPage from '../features/admin/FeedbackListPage';
import LoginPage from '../features/auth/LoginPage';
import RegisterPage from '../features/auth/RegisterPage';
import VerifyEmailPage from '../features/auth/VerifyEmailPage';
import BookingPage from '../features/booking/BookingPage';
import CancelPage from '../features/booking/CancelPage';
import MyBookingsPage from '../features/booking/MyBookingsPage';
import SeatPage from '../features/booking/SeatPage';
import StandingPage from '../features/booking/StandingPage';
import RefundPage from '../features/counter/RefundPage';
import SaleTicketPage from '../features/counter/SaleTicketPage';
import SellPage from '../features/counter/SellPage';
import TodayPage from '../features/counter/TodayPage';
import EmailPage from '../features/email/EmailPage';
import FeedbackPage from '../features/feedback/FeedbackPage';
import HomePage from '../features/home/HomePage';
import NotFoundPage from '../features/notFound/NotFoundPage';
import TestPaymentPage from '../features/payment/TestPaymentPage';
import ExtraCoachesPage from '../features/organizer/ExtraCoachesPage';
import HolidayTrainsPage from '../features/organizer/HolidayTrainsPage';
import ProfilePage from '../features/profile/ProfilePage';
import SearchPage from '../features/search/SearchPage';
import SmsPage from '../features/sms/SmsPage';
import ComingSoonPage from '../features/staff/ComingSoonPage';
import TripsPage from '../features/staff/TripsPage';
import TicketPage from '../features/ticket/TicketPage';
import VerifyTicketPage from '../features/ticket/VerifyTicketPage';
import TrainInfoPage from '../features/trains/TrainInfoPage';
import { GuestRoute, ProtectedRoute, RoleRoute } from './guards';
import { ROLE_PAGES } from './rolePages';

/** The pages of one role that are ready. */
const READY_PAGES = {
  '/admin': <AdminPage />,
  '/admin/trips': <TripsPage area="admin" />,
  '/admin/feedback': <FeedbackListPage />,
  '/organizer': <ExtraCoachesPage />,
  '/organizer/holiday-trains': <HolidayTrainsPage />,
  '/organizer/trips': <TripsPage area="organizer" />,
  '/counter': <SellPage />,
  '/counter/refunds': <RefundPage />,
  '/counter/sales': <TodayPage />,
};

/** The route table: which page belongs to which URL, and who may open it. */
export default function AppRoutes() {
  return (
    <Routes>
      {/* The page of "another company", so it has not our layout. */}
      <Route path="/test-payment/:tranId" element={<TestPaymentPage />} />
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
          {Object.entries(ROLE_PAGES).map(([role, pages]) => (
            <Route key={role} element={<RoleRoute role={role} />}>
              {pages.map(({ path, title }) => (
                <Route
                  key={path}
                  path={path}
                  element={
                    READY_PAGES[path] ?? <ComingSoonPage title={title} />
                  }
                />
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
