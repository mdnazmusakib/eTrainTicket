import { Link } from 'react-router';

import { formatDay, formatTime, toDhakaDay } from '../../lib/dates';
import { countStars } from '../feedback/starText';
import {
  formatFare,
  getRefundNotes,
  getStatusText,
  isCancelledByRailway,
} from './bookingText';

const LINK =
  'inline-flex min-h-11 items-center font-medium text-emerald-800 underline';

/** Why there is no link to cancel (R22.5, R22.10, R22.11). */
const NO_CANCEL = {
  TRIP_CANCELLED:
    'The railway has cancelled this train. You get all your money back.',
  TOO_LATE: 'It is too late to cancel this ticket.',
  NO_REFUNDS: 'This ticket is not refundable.',
};

/**
 * One booking in the list, with its ticket, its refund and its rating.
 *
 * @param {object} props
 * @param {object} props.booking
 * @param {ReturnType<typeof import('../search/useNames').useNames>['names']} props.names
 */
export default function BookingRow({ booking, names }) {
  const { id, trip, departureAt, pnr, seats, totalPaisa, status } = booking;
  const { phase, stars } = booking.feedback;
  const { from, to, className } = names(booking);
  const day = toDhakaDay(new Date(departureAt));
  const isPaid = status === 'CONFIRMED';
  // After the arrival, nobody thinks of a cancellation any more.
  const cancelPhase =
    phase === 'TOO_EARLY' ? booking.cancellation?.phase : undefined;

  return (
    <li className="mt-3 rounded-lg border border-slate-300 bg-white p-4">
      <h3 className="font-bold">
        <Link to={`/bookings/${id}`} className="underline">
          {trip.train.nameEn} ({trip.train.number})
        </Link>
      </h3>
      <p className="mt-1">
        {from} to {to}, {formatDay(day)}, {formatTime(departureAt, day)}
      </p>
      <p className="mt-1">
        {className}: {seats.map(({ label }) => label).join(', ')},{' '}
        {formatFare(totalPaisa)}
      </p>
      <p className="mt-1 text-sm font-medium text-slate-700">
        {[getStatusText(booking), ...getRefundNotes(booking.refunds)].join(
          '. ',
        )}
      </p>
      {isCancelledByRailway(booking) && (
        <p className="mt-1 text-sm wrap-anywhere text-slate-700">
          Reason: {trip.cancelReason}
        </p>
      )}
      {isPaid && (
        <p className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
          <span>
            PNR: <span className="font-mono font-bold">{pnr}</span>
          </span>
          <Link to={`/bookings/${id}/ticket`} className={LINK}>
            View ticket
          </Link>
        </p>
      )}
      {booking.canUpgrade && (
        <Link to={`/bookings/${id}/upgrade`} className={LINK}>
          Look for a free seat
        </Link>
      )}
      {cancelPhase === 'OPEN' && (
        <Link to={`/bookings/${id}/cancel`} className={LINK}>
          Cancel ticket
        </Link>
      )}
      {cancelPhase && cancelPhase !== 'OPEN' && (
        <p className="mt-1 text-sm text-slate-700">{NO_CANCEL[cancelPhase]}</p>
      )}
      {phase === 'OPEN' && (
        // Also for users who have missed the email.
        <p className="flex flex-wrap gap-x-6">
          <Link to={`/bookings/${id}/feedback`} className={LINK}>
            Rate this journey
          </Link>
          <Link to={`/bookings/${id}/feedback#complaint`} className={LINK}>
            Make a complaint
          </Link>
        </p>
      )}
      {phase === 'DONE' && (
        <p className="mt-1 text-sm text-slate-700">
          {stars
            ? `You gave this journey ${countStars(stars)}.`
            : 'You have sent feedback.'}
        </p>
      )}
      {phase === 'CLOSED' && (
        <p className="mt-1 text-sm text-slate-700">
          Feedback is closed. It was open for 30 days after the arrival.
        </p>
      )}
    </li>
  );
}
