import { Link } from 'react-router';

import { useCountdown } from '../../hooks/useCountdown';
import { formatMinutes } from '../../lib/formatMinutes';

const STYLE =
  'mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-amber-600 bg-amber-50 p-4';

/** "Subarna Express (701), JA-55" */
function getSummary({ trip, seats }) {
  const places = seats.map(({ label }) => label).join(', ');

  return `${trip.train.nameEn} (${trip.train.number}), ${places}`;
}

function Countdown({ remainingMs, onEnd }) {
  return (
    <span role="timer" className="font-bold tabular-nums">
      {formatMinutes(useCountdown(remainingMs, onEnd))}
    </span>
  );
}

/**
 * A booking without a ticket yet: the user can still pay, or we are asking the
 * payment company.
 *
 * @param {object} props
 * @param {object} props.booking
 * @param {() => void} props.onEnd - The time is over. Use a function that stays the same.
 */
export default function OpenBooking({ booking, onEnd }) {
  const { id, expiresAt, remainingMs } = booking;
  const canPay = remainingMs > 0;

  return (
    <section className={STYLE}>
      <div>
        <h2 className="font-bold">
          {canPay ? 'Complete your payment' : "We're confirming your payment"}
        </h2>
        {canPay && (
          <p className="mt-1">
            Time left:{' '}
            <Countdown
              // The payment gives new time, so the countdown starts again.
              key={expiresAt}
              remainingMs={remainingMs}
              onEnd={onEnd}
            />
          </p>
        )}
        <p className="mt-1">{getSummary(booking)}</p>
      </div>
      <Link
        to={`/bookings/${id}`}
        className="inline-flex min-h-11 items-center rounded-md bg-emerald-800 px-6 py-2 font-medium text-white hover:bg-emerald-900"
      >
        {canPay ? 'Continue' : 'Details'}
      </Link>
    </section>
  );
}
