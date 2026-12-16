import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import SubmitForm from '../../components/SubmitForm';
import { useApi } from '../../hooks/useApi';
import { useReturn } from '../../hooks/useReturn';
import { useSubmit } from '../../hooks/useSubmit';
import { useNames } from '../search/useNames';
import { ConfirmingPanel, RefundNotice } from './BookingResult';
import HoldPanel from './HoldPanel';
import JourneyCard from './JourneyCard';
import { formatFare } from './bookingText';

/** Other people take seats too, so the page looks again by itself. */
const LOOK_AGAIN_MS = 10_000;
const ASK_PAYMENT_MS = 5_000;

/** What the page says when the passenger can do nothing now. */
const NOTES = {
  NOT_STARTED: {
    title: 'You are not on the train yet',
    text: 'You can change to a seat when the train has left your station.',
  },
  LAST_PART: {
    title: 'You get off at the next stop',
    text: 'On the last part of your journey, you cannot change to a seat.',
  },
  NO_SEAT: {
    title: 'No seat is free right now',
    text: 'A seat must be free from the next stop to your last station. This page looks again by itself.',
  },
  OVER: {
    title: 'This journey is over',
    text: 'You cannot change this ticket any more.',
  },
};

function Panel({ title, children }) {
  return (
    <section
      role="status"
      className="mt-6 rounded-lg border-2 border-emerald-800 bg-emerald-50 p-4"
    >
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** A seat is free: the first click holds it for 5 minutes. */
function TakeSeat({ offer, seatFrom, to, onChange }) {
  const { bookingId, seat, pricePaisa } = offer;
  const form = useSubmit(async () => {
    try {
      await authorizedRequest(`/bookings/${bookingId}/upgrade`, {
        method: 'POST',
      });
    } finally {
      // Also after an error: somebody else may have been faster.
      onChange();
    }
  });

  return (
    <>
      <Panel title={`A seat is free: ${seat}`}>
        <p className="mt-1">
          From {seatFrom} to {to}, for {formatFare(pricePaisa)}. The first one
          who takes it gets it. Then you have 5 minutes to pay.
        </p>
      </Panel>
      <SubmitForm
        form={form}
        button={`Take this seat for ${formatFare(pricePaisa)}`}
      />
      <p className="mt-3 text-sm text-slate-700">
        You can also pay the TTE on the train in cash. Your PNR stays the same.
      </p>
    </>
  );
}

function Content({ offer, names, isBack, onChange }) {
  const { state, seat, waitMs, bookingId, payment } = offer;
  const { to } = names(offer);

  if (state === 'CHECKING' || (isBack && payment === 'PENDING')) {
    return <ConfirmingPanel isOver={state === 'CHECKING'} />;
  }
  if (state === 'HELD') {
    return (
      <HoldPanel
        // With a new seat, everything starts again.
        key={seat}
        path={`/bookings/${bookingId}/upgrade`}
        booking={{
          ...offer,
          status: payment === 'PENDING' ? 'PENDING_PAYMENT' : 'HELD',
        }}
        place={`Seat ${seat} is`}
        hint={`The price is ${formatFare(offer.pricePaisa)}. Your standing ticket stays valid, also when you do not pay.`}
        releaseText="Give the seat back"
        onChange={onChange}
      />
    );
  }
  if (state === 'DONE') {
    return (
      <Panel title={`You have a seat now: ${seat}`}>
        <p className="mt-1">
          Your ticket has changed. The PNR is the same as before.
        </p>
        <Link
          to={`/bookings/${bookingId}/ticket`}
          className="mt-3 inline-flex min-h-11 items-center rounded-md bg-emerald-800 px-6 py-2 font-medium text-white hover:bg-emerald-900"
        >
          View ticket
        </Link>
      </Panel>
    );
  }
  if (state === 'OPEN') {
    const seatFrom = names({ ...offer, from: offer.seatFrom }).from;
    return (
      <TakeSeat offer={offer} seatFrom={seatFrom} to={to} onChange={onChange} />
    );
  }
  const note = NOTES[state] ?? {
    title: 'Please wait a moment',
    text: `You did not pay for the last seat, so others go first. You can try again in ${Math.ceil(waitMs / 60_000)} min, or ask the TTE.`,
  };

  return (
    <Panel title={note.title}>
      <p className="mt-1">{note.text}</p>
    </Panel>
  );
}

/** From a standing ticket to a seat, while the train is running (R8.5, R8.6). */
export default function UpgradePage() {
  const { id } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(id);
  const { data, error, reload } = useApi(
    isNumber ? `/bookings/${id}/upgrade` : null,
    authorizedRequest,
  );
  useReturn(reload);
  const { names, error: namesError } = useNames();
  const [params] = useSearchParams();

  const offer = data?.upgrade;
  const isWaiting = offer?.payment === 'PENDING';
  const isFinal = ['DONE', 'OVER'].includes(offer?.state);

  useEffect(() => {
    if (isFinal) {
      return undefined;
    }
    const timer = setInterval(
      reload,
      isWaiting ? ASK_PAYMENT_MS : LOOK_AGAIN_MS,
    );

    return () => clearInterval(timer);
  }, [isFinal, isWaiting, reload]);

  if (!isNumber || (!data && [400, 404].includes(error?.status))) {
    return (
      <BrokenLink
        title="This link does not work"
        text="There is no such standing ticket."
      />
    );
  }
  if (!data || !names) {
    return <LoadState error={error ?? namesError} onRetry={error && reload} />;
  }

  return (
    <>
      <JourneyCard
        step="Change to a seat"
        {...offer}
        seats={[{ label: offer.place }]}
        isStanding={offer.state !== 'DONE'}
        {...names(offer)}
      />
      {error && <LoadState error={error} onRetry={reload} />}
      <Content
        offer={offer}
        names={names}
        isBack={params.get('payment') === 'return'}
        onChange={reload}
      />
      {offer.refunds.map((refund, index) => (
        // Refunds never change their order.
        <RefundNotice key={index} {...refund} />
      ))}
      <Link
        to="/bookings"
        className="mt-6 inline-flex min-h-11 items-center text-emerald-800 underline"
      >
        My bookings
      </Link>
    </>
  );
}
