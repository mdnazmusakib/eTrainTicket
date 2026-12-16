import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { useReturn } from '../../hooks/useReturn';
import { useNames } from '../search/useNames';
import { BookingResult, ConfirmingPanel } from './BookingResult';
import FareSummary from './FareSummary';
import HoldPanel from './HoldPanel';
import JourneyCard from './JourneyCard';
import { NOT_REFUNDABLE } from './bookingText';

/** How often the page asks while we wait for the payment service. */
const ASK_AGAIN_MS = 5_000;

/**
 * One booking of the user: the price, and then the time to pay, or what has
 * become of it.
 */
export default function BookingPage() {
  const { id } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(id);
  const { data, error, reload } = useApi(
    isNumber ? `/bookings/${id}` : null,
    authorizedRequest,
  );
  useReturn(reload);
  const { names, error: namesError } = useNames();
  const [params] = useSearchParams();

  // The payment page sends the user back with this word. After the end, only an
  // old payment can be open, so nobody can be on the payment page.
  const isBack = params.get('payment') === 'return';
  const { payment, status } = data?.booking ?? {};
  const isConfirming =
    payment === 'PENDING' &&
    (status === 'EXPIRED' || (isBack && status === 'PENDING_PAYMENT'));

  useEffect(() => {
    if (!isConfirming) {
      return undefined;
    }
    const timer = setInterval(reload, ASK_AGAIN_MS);

    return () => clearInterval(timer);
  }, [isConfirming, reload]);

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
  if (!data || !names) {
    return <LoadState error={error ?? namesError} onRetry={error && reload} />;
  }

  const { booking } = data;
  // Always after the message: on a phone, the message must be visible at once.
  // Not for a booking that has ended: the railway may have paid everything back.
  const isOver = ['EXPIRED', 'CANCELLED'].includes(booking.status);
  const price = (
    <FareSummary
      {...booking}
      note={booking.isRefundable || isOver ? undefined : NOT_REFUNDABLE}
    />
  );

  return (
    <>
      <JourneyCard
        step={`Booking ${booking.id}`}
        {...booking}
        train={booking.trip.train}
        {...names(booking)}
      />
      {/* The last known booking stays on the page. Without this text, the time
          would stand at 0:00 and nobody would know why. */}
      {error && <LoadState error={error} onRetry={reload} />}
      {isConfirming && (
        <ConfirmingPanel isOver={booking.status === 'EXPIRED'} />
      )}
      {!isConfirming && booking.remainingMs > 0 && (
        // The key starts everything again after the payment has started.
        <HoldPanel key={booking.expiresAt} booking={booking} onChange={reload}>
          {price}
        </HoldPanel>
      )}
      {!isConfirming && booking.remainingMs === 0 && (
        <BookingResult booking={booking} />
      )}
      {(isConfirming || booking.remainingMs === 0) && price}
      <Link
        to="/bookings"
        className="mt-6 inline-block text-emerald-800 underline"
      >
        My bookings
      </Link>
    </>
  );
}
