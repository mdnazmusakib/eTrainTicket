import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { ApiError } from '../../api/apiClient';
import { toMessage } from '../../api/errorMessage';
import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import { useCountdown } from '../../hooks/useCountdown';
import { formatMinutes } from '../../lib/formatMinutes';
import { goTo } from '../../lib/goTo';
import PaymentMethods from './PaymentMethods';
import { FAILED_PAYMENT_TEXT, formatFare } from './bookingText';

/**
 * A click in the last seconds would reach the server too late, so the button is
 * gone by then (Sakib, 2026-12-15). The server checks the time itself.
 */
const LAST_SECONDS = 5;

function getTexts({ status, payment, refunds }) {
  if (status === 'PENDING_PAYMENT') {
    return {
      title: 'Your payment is not finished',
      text: 'The payment page is still open. Your seats stay held until the time is over.',
      button: 'Continue to payment',
    };
  }
  if (payment === 'REFUNDED') {
    return {
      title: 'We could not accept this payment',
      text: `You get the full ${formatFare(refunds.at(-1).amountPaisa)} back. Your seats are still held for you. Please try another card.`,
      button: 'Try again',
    };
  }
  if (FAILED_PAYMENT_TEXT[payment]) {
    return {
      title: FAILED_PAYMENT_TEXT[payment],
      text: 'You were not charged. Your seats are still held for you until the time is over.',
      button: 'Try again',
    };
  }
  return {
    title: 'Your seats are held for you',
    text: 'When you go to the payment, you get 2 more minutes, once.',
    button: 'Proceed to payment',
  };
}

/**
 * What the user can do before the time is over: pay, or give the seats back.
 *
 * @param {object} props
 * @param {object} props.booking
 * @param {() => void} props.onChange - Use a function that stays the same.
 * @param {import('react').ReactNode} props.children - between the message and the bar at the bottom
 */
export default function HoldPanel({ booking, onChange, children }) {
  const navigate = useNavigate();
  const secondsLeft = useCountdown(booking.remainingMs, onChange);
  const [error, setError] = useState(null);
  const [isSending, setIsSending] = useState(false);
  // The same key = the same try. After a lost answer, a second click must not
  // start a second payment (R10.3).
  const key = useRef(null);
  const { title, text, button } = getTexts(booking);

  const { data, error: listError, reload } = useApi('/payments/providers');
  const [choice, setChoice] = useState(null);
  const last = booking.paymentProvider;
  const provider =
    choice ?? (data?.providers.includes(last) ? last : data?.providers[0]);
  const isOtherPage = booking.status === 'PENDING_PAYMENT' && provider !== last;

  // The payment page closes a little before the seats are free again.
  const closedSeconds = (booking.remainingMs - booking.payRemainingMs) / 1000;
  const canPay = secondsLeft - closedSeconds > LAST_SECONDS;

  async function send(action, options) {
    setError(null);
    setIsSending(true);
    try {
      return await authorizedRequest(`/bookings/${booking.id}/${action}`, {
        method: 'POST',
        ...options,
      });
    } catch (caught) {
      setError(caught);
      // The server has answered, so the next click is a new try.
      if (caught instanceof ApiError) {
        key.current = null;
      }
      onChange();
      return null;
    } finally {
      setIsSending(false);
    }
  }

  function choose(next) {
    setChoice(next);
    // Another company is a new try. With the old key, the server would open the
    // page of the old company again.
    key.current = null;
  }

  async function pay() {
    key.current ??= crypto.randomUUID();
    const answer = await send('payments', {
      headers: { 'Idempotency-Key': key.current },
      body: { provider },
    });
    if (answer) {
      // The back button of the browser must not say "we are confirming".
      navigate(`/bookings/${booking.id}`, { replace: true });
      goTo(answer.paymentUrl);
    }
  }

  async function release() {
    if (await send('release')) {
      onChange();
    }
  }

  return (
    <>
      <section className="mt-6 rounded-lg border-2 border-emerald-800 bg-emerald-50 p-4">
        <div role="status">
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="mt-1">{text}</p>
        </div>
        {!canPay && (
          <p className="mt-3 font-medium text-amber-900">
            There is not enough time left to pay. When the time is over, you can
            choose seats again.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 font-medium text-red-700">
            {toMessage(error)}
          </p>
        )}
        <button
          type="button"
          disabled={isSending}
          onClick={release}
          className="mt-4 min-h-11 cursor-pointer rounded-md border-2 border-red-700 bg-white px-6 py-2 font-medium text-red-700"
        >
          Release seats
        </button>
      </section>
      {canPay &&
        (provider ? (
          <PaymentMethods
            providers={data.providers}
            selected={provider}
            onSelect={choose}
            isDisabled={isSending}
          />
        ) : (
          <LoadState error={listError} onRetry={reload} />
        ))}
      {children}
      {/* Always visible, like on the seat page. */}
      <div className="sticky bottom-0 -mx-4 mt-6 flex min-h-20 items-center justify-between gap-4 border-t border-slate-300 bg-white px-4 py-3">
        <p>
          <span className="block text-sm text-slate-600">Time left</span>
          {/* A screen reader must not read every second, so this is no live region. */}
          <span
            role="timer"
            className="block text-2xl font-bold text-emerald-900 tabular-nums"
          >
            {formatMinutes(secondsLeft)}
          </span>
        </p>
        {canPay && provider && (
          <button
            type="button"
            disabled={isSending}
            onClick={pay}
            className="min-h-11 cursor-pointer rounded-md bg-emerald-800 px-6 py-2 font-medium text-white"
          >
            {isSending
              ? 'Please wait...'
              : isOtherPage
                ? 'Proceed to payment'
                : button}
          </button>
        )}
      </div>
    </>
  );
}
