import { Link } from 'react-router';

import { toSeatsUrl } from '../search/searchUrls';
import { REFUND_TEXT, STATUS_TEXT, formatFare } from './bookingText';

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
          The time for your seats is over. If you have paid, you still get the
          seats when they are free. If not, you get all your money back.
        </p>
      )}
    </section>
  );
}

/** Money that goes back (BR-11). */
function RefundNotice({ reason, amountPaisa }) {
  return (
    <section className="mt-4 rounded-lg border-2 border-sky-800 bg-sky-50 p-4">
      <h2 className="text-lg font-bold">
        Your refund is on its way: {formatFare(amountPaisa)}
      </h2>
      <p className="mt-1">
        {REFUND_TEXT[reason]} You get the full amount back.
      </p>
    </section>
  );
}

/** What has become of a booking that is not a hold any more. */
export function BookingResult({ booking }) {
  const { id, pnr, status, trip, totalPaisa, refunds } = booking;

  return (
    <>
      <div role="status">
        {status === 'CONFIRMED' ? (
          <section className="mt-6 flex gap-4 rounded-lg border-2 border-emerald-800 bg-emerald-50 p-4">
            <Check />
            <div>
              <h2 className="text-lg font-bold">Your seats are booked</h2>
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
            </div>
          </section>
        ) : (
          <h2 className="mt-6 text-lg font-bold">{STATUS_TEXT[status]}</h2>
        )}
        {refunds.map((refund, index) => (
          // Refunds never change their order.
          <RefundNotice key={index} {...refund} />
        ))}
      </div>
      {['EXPIRED', 'CANCELLED'].includes(status) && (
        <Link
          to={toSeatsUrl(trip.id, booking)}
          className="mt-4 inline-block rounded-md bg-emerald-800 px-4 py-2 font-medium text-white"
        >
          Choose seats again
        </Link>
      )}
    </>
  );
}
