import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { toMessage } from '../../api/errorMessage';
import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { useCountdown } from '../../hooks/useCountdown';
import { useReturn } from '../../hooks/useReturn';
import { toSeatsUrl } from '../search/searchUrls';
import { useTravelInfo } from '../search/useTravelInfo';
import { STATUS_TEXT, formatFare } from './bookingText';
import JourneyCard from './JourneyCard';

/**
 * A click in the last seconds would reach the server too late, so the button is
 * gone by then (Sakib, 2026-12-15). The server checks the time itself.
 */
const LAST_SECONDS = 5;

const formatMinutes = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The countdown, and what the user can do before it ends. */
function HoldPanel({ booking, onChange }) {
  const secondsLeft = useCountdown(booking.remainingMs, onChange);
  const [error, setError] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const isPaying = booking.status === 'PENDING_PAYMENT';

  async function send(action) {
    setError(null);
    setIsSending(true);
    try {
      await authorizedRequest(`/bookings/${booking.id}/${action}`, {
        method: 'POST',
      });
    } catch (caught) {
      setError(caught);
    }
    setIsSending(false);
    onChange();
  }

  return (
    <section className="mt-6 rounded-lg border-2 border-emerald-800 bg-emerald-50 p-4">
      <h2 className="font-bold">
        {isPaying ? 'Time left for the payment' : 'Your seats are held for you'}
      </h2>
      {/* A screen reader must not read every second, so this is no live region. */}
      <p
        role="timer"
        className="mt-1 text-4xl font-bold text-emerald-900 tabular-nums"
      >
        {formatMinutes(secondsLeft)}
      </p>
      <p className="mt-1 text-sm">
        After this time, other people can take the seats.
      </p>
      {isPaying ? (
        <p role="status" className="mt-4 font-medium">
          The payment page is not built yet. It comes in phase P5.
        </p>
      ) : (
        <p className="mt-4 text-sm">
          When you go to the payment, you get 10 minutes from that moment, once.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 font-medium text-red-700">
          {toMessage(error)}
        </p>
      )}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {!isPaying && secondsLeft > LAST_SECONDS && (
          <button
            type="button"
            disabled={isSending}
            onClick={() => send('payments')}
            className="min-h-11 cursor-pointer rounded-md bg-emerald-800 px-6 py-2 font-medium text-white"
          >
            Proceed to payment
          </button>
        )}
        <button
          type="button"
          disabled={isSending}
          onClick={() => send('release')}
          className="min-h-11 cursor-pointer rounded-md border-2 border-red-700 bg-white px-6 py-2 font-medium text-red-700"
        >
          Release seats
        </button>
      </div>
    </section>
  );
}

/** One booking of the user: the countdown of a hold, or what has become of it. */
export default function BookingPage() {
  const { id } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(id);
  const { data, error, reload } = useApi(
    isNumber ? `/bookings/${id}` : null,
    authorizedRequest,
  );
  useReturn(reload);
  const { info, error: infoError } = useTravelInfo();

  if (!isNumber) {
    return <BrokenLink />;
  }
  if (!data && [400, 404].includes(error?.status)) {
    return (
      <BrokenLink
        title="This link does not work"
        text="There is no such booking."
      />
    );
  }
  if (!data || !info) {
    return <LoadState error={error ?? infoError} onRetry={error && reload} />;
  }

  const { booking } = data;
  const nameOf = (code) =>
    info.stations.find((station) => station.code === code)?.nameEn ?? code;
  const className =
    info.coachClasses.find(({ code }) => code === booking.class)?.displayName ??
    booking.class;

  return (
    <>
      <JourneyCard
        step={`Booking ${booking.id}`}
        {...booking}
        train={booking.trip.train}
        from={nameOf(booking.from)}
        to={nameOf(booking.to)}
        className={className}
      />
      <p className="mt-4 flex justify-between text-lg font-bold">
        <span>Total</span>
        <span className="tabular-nums">{formatFare(booking.totalPaisa)}</span>
      </p>
      {/* The last known booking stays on the page. Without this text, the time
          would stand at 0:00 and nobody would know why. */}
      {error && <LoadState error={error} onRetry={reload} />}
      {booking.remainingMs > 0 ? (
        // The key starts the countdown again after the payment has started.
        <HoldPanel
          key={booking.expiresAt}
          booking={booking}
          onChange={reload}
        />
      ) : (
        <section className="mt-6">
          <div role="status">
            <h2 className="text-lg font-bold">{STATUS_TEXT[booking.status]}</h2>
          </div>
          {['EXPIRED', 'CANCELLED'].includes(booking.status) && (
            <Link
              to={toSeatsUrl(booking.trip.id, booking)}
              className="mt-3 inline-block rounded-md bg-emerald-800 px-4 py-2 font-medium text-white"
            >
              Choose seats again
            </Link>
          )}
        </section>
      )}
      <Link
        to="/bookings"
        className="mt-6 inline-block text-emerald-800 underline"
      >
        My bookings
      </Link>
    </>
  );
}
