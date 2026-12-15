import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { apiRequest } from '../../api/apiClient';
import { toMessage } from '../../api/errorMessage';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import { useApi } from '../../hooks/useApi';
import { useCountdown } from '../../hooks/useCountdown';
import { formatMinutes } from '../../lib/formatMinutes';
import { goTo } from '../../lib/goTo';
import { formatFare } from '../booking/bookingText';

const BUTTON =
  'min-h-11 w-full cursor-pointer rounded-md px-4 py-2 font-medium disabled:cursor-wait disabled:opacity-60';
const SECOND_BUTTON = `${BUTTON} border-2 border-slate-400 bg-white text-slate-900`;

function Lock() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6 fill-none stroke-current stroke-2"
    >
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function PaymentForm({ payment, reload }) {
  const { tranId, amountPaisa, remainingMs, status } = payment;
  const secondsLeft = useCountdown(remainingMs, reload);
  const [error, setError] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const isOpen = status === 'PENDING' && remainingMs > 0;

  /** The server remembers the first click only, and says where to go. */
  async function finish(action) {
    setError(null);
    setIsSending(true);
    try {
      const { returnUrl } = await apiRequest(
        `/test-gateway/payments/${tranId}`,
        { method: 'POST', body: { action } },
      );
      goTo(returnUrl);
    } catch (caught) {
      setError(caught);
    }
    setIsSending(false);
  }
  const button = (action, text, className = SECOND_BUTTON) => (
    <button
      type="button"
      disabled={isSending}
      onClick={() => finish(action)}
      className={className}
    >
      {text}
    </button>
  );

  return (
    <>
      <dl className="mt-4 rounded-md bg-slate-100 p-4">
        <dt className="text-sm text-slate-600">Amount</dt>
        <dd className="text-3xl font-bold tabular-nums">
          {formatFare(amountPaisa)}
        </dd>
        <dt className="mt-3 text-sm text-slate-600">Pay to</dt>
        <dd>eTrainTicket (learning project)</dd>
        <dt className="mt-3 text-sm text-slate-600">Payment number</dt>
        <dd className="wrap-anywhere">{tranId}</dd>
      </dl>
      {error && (
        <p role="alert" className="mt-4 font-medium text-red-700">
          {toMessage(error)}
        </p>
      )}
      {isOpen ? (
        <>
          <p className="mt-4">
            This page closes in{' '}
            <span role="timer" className="font-bold tabular-nums">
              {formatMinutes(secondsLeft)}
            </span>
          </p>
          <div className="mt-4 flex flex-col gap-3">
            {button(
              'PAY',
              `Pay ${formatFare(amountPaisa)}`,
              `${BUTTON} bg-sky-900 text-white`,
            )}
            {button('CANCEL', 'Cancel and go back')}
          </div>
          <section className="mt-6 border-t border-slate-200 pt-4">
            <h2 className="font-bold">Try a problem</h2>
            <div className="mt-3 flex flex-col gap-3">
              {button('FAIL', 'Let the payment fail')}
              {button(
                'PAY_SLOWLY',
                'Pay, but the confirmation comes 2 minutes later',
              )}
            </div>
          </section>
        </>
      ) : (
        <>
          <p role="status" className="mt-4 font-medium">
            This payment page is closed.
          </p>
          <div className="mt-4">{button('CANCEL', 'Back to your booking')}</div>
        </>
      )}
    </>
  );
}

/**
 * Plays the payment page of another company. WHY it has no header and no menu of
 * our website: the real page in part 2 of P5 does not have them either.
 */
export default function TestPaymentPage() {
  const { tranId } = useParams();
  const { data, error, reload } = useApi(
    `/test-gateway/payments/${encodeURIComponent(tranId)}`,
  );

  return (
    <div className="flex min-h-screen flex-col items-center bg-slate-200 px-4 py-8 text-slate-900">
      <main className="w-full max-w-md overflow-hidden rounded-lg bg-white shadow-lg">
        <p className="bg-amber-300 px-4 py-2 text-center font-bold">
          TEST PAGE: no real money, no real card
        </p>
        <div className="p-6">
          <div className="flex items-center gap-2 text-sky-900">
            <Lock />
            <PageHeading>Test payment</PageHeading>
          </div>
          {data && (
            <PaymentForm
              key={data.payment.status}
              payment={data.payment}
              reload={reload}
            />
          )}
          {!data && error?.status === 404 && (
            <>
              <p className="mt-4">
                This payment does not exist any more. You were not charged.
              </p>
              <Link
                to="/bookings"
                className="mt-4 inline-block text-sky-900 underline"
              >
                My bookings
              </Link>
            </>
          )}
          {!data && error?.status !== 404 && (
            <LoadState error={error} onRetry={reload} />
          )}
        </div>
      </main>
    </div>
  );
}
