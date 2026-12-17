import { Link } from 'react-router';

import Button from '../../components/Button';
import Card from '../../components/Card';
import TextLink from '../../components/TextLink';
import { formatDay, formatTime, toDhakaDay } from '../../lib/dates';
import { countStars } from '../feedback/starText';
import {
  formatFare,
  getRefundNotes,
  getStatusText,
  isCancelledByRailway,
} from './bookingText';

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

  const hasActions =
    isPaid || booking.canUpgrade || cancelPhase === 'OPEN' || phase === 'OPEN';

  return (
    <Card as="li" className="mt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-lg font-bold">
          <Link to={`/bookings/${id}`} className="underline">
            {trip.train.nameEn} ({trip.train.number})
          </Link>
        </h3>
        <p className="text-sm font-medium text-slate-700">
          {[getStatusText(booking), ...getRefundNotes(booking.refunds)].join(
            '. ',
          )}
        </p>
      </div>
      <p className="mt-1">
        {from} to {to}, {formatDay(day)}, {formatTime(departureAt, day)}
      </p>
      <p className="mt-1">
        {className}: {seats.map(({ label }) => label).join(', ')},{' '}
        {formatFare(totalPaisa)}
      </p>
      {isPaid && (
        <p className="mt-1">
          PNR: <span className="font-mono font-bold">{pnr}</span>
        </p>
      )}
      {isCancelledByRailway(booking) && (
        <p className="mt-1 text-sm wrap-anywhere text-slate-700">
          Reason: {trip.cancelReason}
        </p>
      )}
      {cancelPhase && cancelPhase !== 'OPEN' && (
        <p className="mt-1 text-sm text-slate-700">{NO_CANCEL[cancelPhase]}</p>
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
      {hasActions && (
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
          {isPaid && (
            <Button look="quiet" to={`/bookings/${id}/ticket`}>
              View ticket
            </Button>
          )}
          {booking.canUpgrade && (
            <TextLink to={`/bookings/${id}/upgrade`}>
              Look for a free seat
            </TextLink>
          )}
          {cancelPhase === 'OPEN' && (
            <TextLink to={`/bookings/${id}/cancel`}>Cancel ticket</TextLink>
          )}
          {phase === 'OPEN' && (
            // Also for users who have missed the email.
            <>
              <TextLink to={`/bookings/${id}/feedback`}>
                Rate this journey
              </TextLink>
              <TextLink to={`/bookings/${id}/feedback#complaint`}>
                Make a complaint
              </TextLink>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
