import { Link } from 'react-router';

import { toMessage } from '../../api/errorMessage';
import { useCountdown } from '../../hooks/useCountdown';
import { formatMinutes } from '../../lib/formatMinutes';

/** What people must know before they buy. */
export function Note({ children }) {
  return (
    <p className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
      {children}
    </p>
  );
}

/** After unpaid holds, the user must wait for this train (BR-32). */
export function WaitNote({ waitMs, onEnd }) {
  const secondsLeft = useCountdown(waitMs, onEnd);

  return (
    <Note>
      You did not pay for your last seats on this train. You can hold seats here
      again in{' '}
      <strong role="timer" className="tabular-nums">
        {formatMinutes(secondsLeft)}
      </strong>
      .
    </Note>
  );
}

/** Why the server did not hold the seats. */
export function HoldError({ error }) {
  return (
    <p role="alert" className="mt-4 font-medium text-red-700">
      {toMessage(error)}{' '}
      {error.code === 'HOLD_ON_OTHER_TRAIN' && (
        <Link to="/bookings" className="underline">
          Open my bookings
        </Link>
      )}
    </p>
  );
}
