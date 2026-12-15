import { useEffect } from 'react';
import { Link } from 'react-router';

import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { useReturn } from '../../hooks/useReturn';
import { formatDay, formatTime, toDhakaDay } from '../../lib/dates';
import { STATUS_TEXT, countSeats, formatFare } from './bookingText';
import PageHeading from '../../components/PageHeading';

function BookingRow({ booking }) {
  const { id, trip, from, to, departureAt, seats, totalPaisa, status } =
    booking;
  const refundPaisa = booking.refunds.reduce(
    (sum, { amountPaisa }) => sum + amountPaisa,
    0,
  );
  const day = toDhakaDay(new Date(departureAt));

  return (
    <li className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
      <h2 className="font-bold">
        <Link to={`/bookings/${id}`} className="underline">
          {trip.train.nameEn} ({trip.train.number})
        </Link>
      </h2>
      <p className="mt-1">
        {from} to {to}, {formatDay(day)}, {formatTime(departureAt, day)}
      </p>
      <p className="mt-1">
        {seats.map(({ label }) => label).join(', ')}, {formatFare(totalPaisa)}
      </p>
      <p className="mt-1 text-sm font-medium text-slate-700">
        {STATUS_TEXT[status]}
        {refundPaisa > 0 &&
          `. Your refund is on its way: ${formatFare(refundPaisa)}`}
      </p>
    </li>
  );
}

/** The newest 20 bookings of the user. The list stays right while it is open. */
export default function MyBookingsPage() {
  const { data, error, reload } = useApi('/bookings', authorizedRequest);
  useReturn(reload);

  useEffect(() => {
    const times = (data?.bookings ?? [])
      .map(({ remainingMs }) => remainingMs)
      .filter((ms) => ms > 0);
    if (times.length === 0) {
      return undefined;
    }
    // The new answer starts this effect again, for the next hold.
    const timer = setTimeout(reload, Math.min(...times));

    return () => clearTimeout(timer);
  }, [data, reload]);

  return (
    <>
      <PageHeading>My bookings</PageHeading>
      {(error || !data) && <LoadState error={error} onRetry={reload} />}
      {data && (
        <>
          <p className="mt-2">
            You can still book {countSeats(data.ticketsLeftToday)} today.
          </p>
          {data.bookings.length === 0 && (
            <p className="mt-4">You have no bookings yet.</p>
          )}
          <ul>
            {data.bookings.map((booking) => (
              <BookingRow key={booking.id} booking={booking} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
