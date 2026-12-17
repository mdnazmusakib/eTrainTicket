import Button from '../../components/Button';
import Notice from '../../components/Notice';
import { useCountdown } from '../../hooks/useCountdown';
import { formatMinutes } from '../../lib/formatMinutes';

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
    <Notice tone="warning">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        <Button to={`/bookings/${id}`}>
          {canPay ? 'Continue' : 'Details'}
        </Button>
      </div>
    </Notice>
  );
}
