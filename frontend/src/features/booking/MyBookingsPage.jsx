import { Link } from 'react-router';

import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import { useApi } from '../../hooks/useApi';
import { useReturn } from '../../hooks/useReturn';
import { useNames } from '../search/useNames';
import BookingRow from './BookingRow';
import OpenBooking from './OpenBooking';
import PastBookings from './PastBookings';
import { countSeats } from './bookingText';

/**
 * The tickets of the user: upcoming and past, like on big ticket sites (R21.3).
 * Seats that nobody has paid for are only a message on top.
 */
export default function MyBookingsPage() {
  const { data, error, reload } = useApi('/bookings', authorizedRequest);
  const { names, error: namesError } = useNames();
  useReturn(reload);
  const isReady = data && names;

  return (
    <>
      <PageHeading>My bookings</PageHeading>
      {(error || !isReady) && (
        <LoadState error={error ?? namesError} onRetry={reload} />
      )}
      {isReady && (
        <>
          <p className="mt-2">
            You can still book {countSeats(data.ticketsLeftToday)} today.
          </p>
          {data.open.map((booking) => (
            <OpenBooking key={booking.id} booking={booking} onEnd={reload} />
          ))}
          <section className="mt-8">
            <h2 className="text-lg font-bold">Upcoming</h2>
            {data.upcoming.length === 0 && (
              <p className="mt-2">
                You have no upcoming journeys.{' '}
                <Link to="/" className="text-emerald-800 underline">
                  Search for a train
                </Link>
              </p>
            )}
            <ul>
              {data.upcoming.map((booking) => (
                <BookingRow key={booking.id} booking={booking} names={names} />
              ))}
            </ul>
          </section>
          <section className="mt-8">
            <h2 className="text-lg font-bold">Past and refunded</h2>
            {data.past.length === 0 ? (
              <p className="mt-2">Nothing here yet.</p>
            ) : (
              <PastBookings
                past={data.past}
                hasMorePast={data.hasMorePast}
                names={names}
              />
            )}
          </section>
        </>
      )}
    </>
  );
}
