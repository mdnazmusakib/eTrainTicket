import { Link } from 'react-router';

import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { formatDay, formatTime, toDhakaDay } from '../../lib/dates';
import { STATUS_TEXT, countSeats, formatFare } from './bookingText';

function BookingRow({ booking }) {
  const { id, trip, from, to, departureAt, seats, totalPaisa, status } =
    booking;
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
      </p>
    </li>
  );
}

/** The newest 20 bookings of the user. */
export default function MyBookingsPage() {
  const { data, error } = useApi('/bookings', authorizedRequest);

  return (
    <>
      <h1 className="text-2xl font-bold">My bookings</h1>
      {data ? (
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
      ) : (
        <LoadState error={error} />
      )}
    </>
  );
}
