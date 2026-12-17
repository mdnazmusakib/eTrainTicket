import { Link } from 'react-router';

import { formatMoment, toDhakaDay } from '../../lib/dates';
import { toSearchUrl, toSeatsUrl, toStandingUrl } from '../search/searchUrls';
import {
  REFUND_TEXT,
  formatFare,
  getRefundNotes,
  getStatusText,
  isCancelledByRailway,
} from './bookingText';

function Check() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-10 shrink-0 fill-none stroke-emerald-800 stroke-2"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m7.5 12.5 3 3 6-7" strokeLinecap="round" />
    </svg>
  );
}

/** We have asked the payment service, and it has no answer yet. */
export function ConfirmingPanel({ isOver }) {
  return (
    <section
      role="status"
      className="mt-6 rounded-lg border-2 border-amber-600 bg-amber-50 p-4"
    >
      <h2 className="text-lg font-bold">
        We&apos;re confirming your payment...
      </h2>
      <p className="mt-1">
        This can take a few minutes. Please do not pay again. This page changes
        by itself, and you can also close it.
      </p>
      {isOver && (
        <p className="mt-2">
          The time for your booking is over. If you have paid, you still get
          your place when it is free. If not, you get all your money back.
        </p>
      )}
    </section>
  );
}

/** Money that goes back (BR-11). */
export function RefundNotice({
  reason,
  status,
  amountPaisa,
  deductionPaisa,
  paidAt,
}) {
  return (
    <section className="mt-4 rounded-lg border-2 border-sky-800 bg-sky-50 p-4">
      <h2 className="text-lg font-bold">
        {getRefundNotes([{ status, amountPaisa }])[0]}
      </h2>
      <p className="mt-1">
        {REFUND_TEXT[reason]}{' '}
        {reason === 'CANCELLED_BY_USER'
          ? `We kept ${formatFare(deductionPaisa)} and the service charge.`
          : 'You get the full amount back.'}
      </p>
      <p className="mt-1">
        {status === 'PAID'
          ? `Paid back on ${formatMoment(paidAt)}. This is a simulation, so no real money moves.`
          : 'In real life, this takes up to 8 working days. In this simulation, it takes about 10 minutes.'}
      </p>
    </section>
  );
}

/** What has become of a booking that is not a hold any more. */
export function BookingResult({ booking }) {
  const { id, pnr, status, trip, totalPaisa, refunds, departureAt } = booking;
  const isByRailway = isCancelledByRailway(booking);
  const toPlaceUrl = booking.isStanding ? toStandingUrl : toSeatsUrl;
  const toPlaceText = booking.isStanding ? 'Try again' : 'Choose seats again';

  return (
    <>
      <div role="status">
        {status === 'CONFIRMED' ? (
          <section className="mt-6 flex gap-4 rounded-lg border-2 border-emerald-800 bg-emerald-50 p-4">
            <Check />
            <div>
              <h2 className="text-lg font-bold">
                {booking.isStanding
                  ? 'Your standing ticket is booked'
                  : 'Your seats are booked'}
              </h2>
              <p className="mt-1">
                We have received your payment of {formatFare(totalPaisa)}.
              </p>
              <p className="mt-1">
                PNR: <strong className="font-mono">{pnr}</strong>. We also send
                it to your email.
              </p>
              <Link
                to={`/bookings/${id}/ticket`}
                className="mt-3 inline-flex min-h-11 items-center rounded-md bg-emerald-800 px-6 py-2 font-medium text-white hover:bg-emerald-900"
              >
                View ticket
              </Link>
              {booking.canUpgrade && (
                <p className="mt-3">
                  <Link
                    to={`/bookings/${id}/upgrade`}
                    className="inline-flex min-h-11 items-center font-medium text-emerald-800 underline"
                  >
                    Look for a free seat
                  </Link>
                </p>
              )}
            </div>
          </section>
        ) : (
          <>
            <h2 className="mt-6 text-lg font-bold">{getStatusText(booking)}</h2>
            {isByRailway && (
              <p className="mt-1 wrap-anywhere">
                We are sorry. Reason: {trip.cancelReason}
              </p>
            )}
          </>
        )}
        {refunds.map((refund, index) => (
          // Refunds never change their order.
          <RefundNotice key={index} {...refund} />
        ))}
      </div>
      {['EXPIRED', 'CANCELLED'].includes(status) && (
        <Link
          to={
            trip.cancelReason
              ? toSearchUrl({
                  from: booking.from,
                  to: booking.to,
                  class: booking.class,
                  date: toDhakaDay(new Date(departureAt)),
                })
              : toPlaceUrl(trip.id, booking)
          }
          className="mt-4 inline-block rounded-md bg-emerald-800 px-4 py-2 font-medium text-white"
        >
          {trip.cancelReason ? 'Find another train' : toPlaceText}
        </Link>
      )}
    </>
  );
}
