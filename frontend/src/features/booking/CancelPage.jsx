import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { cancelBooking, requestCancelCode } from '../../api/booking.api';
import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import SubmitForm from '../../components/SubmitForm';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { formatDay, formatMoment, toDhakaDay } from '../../lib/dates';
import CodeField from '../auth/CodeField';
import { useNames } from '../search/useNames';
import { formatFare } from './bookingText';

const CARD = 'mt-4 rounded-lg border border-slate-300 bg-white p-4';
const LINK =
  'inline-flex min-h-11 items-center font-medium text-emerald-800 underline';

/** Why there is nothing to cancel. */
const NO_CANCELLATION = {
  TRIP_CANCELLED: {
    title: 'The railway has cancelled this train',
    text: 'You get all your money back. You do not need to do anything.',
  },
  NO_REFUNDS: {
    title: 'This ticket cannot be cancelled',
    text: 'Tickets for XTRA coaches and holiday trains are not refundable.',
  },
  TOO_LATE: {
    title: 'It is too late to cancel',
    text: 'A ticket can be cancelled until 6 hours before the train leaves its first station.',
  },
};

/** The rules of the railway (R22.1 to R22.5). The server calculates the amount. */
const RULES = [
  { time: '48 hours or more', percent: 10 },
  { time: '24 to 48 hours', percent: 25 },
  { time: '12 to 24 hours', percent: 50 },
  { time: '6 to 12 hours', percent: 75 },
];

function Amounts({ totalPaisa, cancellation }) {
  const { percent, deductionPaisa, serviceChargePaisa, refundPaisa } =
    cancellation;
  const rows = [
    ['You paid', formatFare(totalPaisa)],
    [`Deduction (${percent}%)`, `−${formatFare(deductionPaisa)}`],
    ['Service charge, not refundable', `−${formatFare(serviceChargePaisa)}`],
  ];

  return (
    <section className={CARD}>
      <h2 className="font-bold">Your refund</h2>
      <dl className="mt-2">
        {rows.map(([name, amount]) => (
          <div key={name} className="flex justify-between gap-4 py-1">
            <dt className="text-slate-600">{name}</dt>
            <dd className="tabular-nums">{amount}</dd>
          </div>
        ))}
        <div className="mt-1 flex justify-between gap-4 border-t border-slate-200 pt-2 text-lg font-bold">
          <dt>You get back</dt>
          <dd className="tabular-nums">{formatFare(refundPaisa)}</dd>
        </div>
      </dl>
    </section>
  );
}

function Rules({ percent: current }) {
  return (
    <table className="mt-2 w-full text-left text-sm">
      <thead>
        <tr className="border-b border-slate-300">
          <th scope="col" className="py-2">
            Before the departure
          </th>
          <th scope="col" className="py-2 text-right">
            Deduction
          </th>
        </tr>
      </thead>
      <tbody>
        {RULES.map(({ time, percent }) => (
          <tr
            key={percent}
            className={`border-b border-slate-200 ${percent === current ? 'bg-emerald-50 font-bold' : ''}`}
          >
            <th
              scope="row"
              className={`py-2 ${percent === current ? '' : 'font-normal'}`}
            >
              {time}
              {percent === current && ' (now)'}
            </th>
            <td className="py-2 text-right tabular-nums">{percent}%</td>
          </tr>
        ))}
        <tr>
          <th scope="row" className="py-2 font-normal">
            Less than 6 hours
          </th>
          <td className="py-2 text-right">No refund</td>
        </tr>
      </tbody>
    </table>
  );
}

/** First the code by SMS, and then the cancellation (R22.12). */
function CancelForm({ id, refundPaisa, onOutdated }) {
  const navigate = useNavigate();
  const [isCodeSent, setIsCodeSent] = useState(false);
  // When the rules say something else now, the page must show it.
  const keepFresh = async (action) => {
    try {
      await action();
    } catch (error) {
      if (error.status === 409) {
        onOutdated();
      }
      throw error;
    }
  };
  const requestForm = useSubmit(() =>
    keepFresh(async () => {
      await requestCancelCode(id);
      setIsCodeSent(true);
    }),
  );
  const cancelForm = useSubmit(({ code }) =>
    keepFresh(async () => {
      await cancelBooking(id, { code, refundPaisa });
      // replace: the back button must not open this page again.
      navigate(`/bookings/${id}`, { replace: true });
    }),
  );

  return (
    <section className={CARD}>
      <h2 className="font-bold">Cancel this ticket</h2>
      {isCodeSent && (
        <>
          <p role="status" className="mt-2">
            We have sent a code to your phone. This is a simulation:{' '}
            <a
              href="/sms"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-800 underline"
            >
              read your SMS (new tab)
            </a>
            . The code works for 10 minutes.
          </p>
          <SubmitForm form={cancelForm} button="Cancel my ticket" look="danger">
            <CodeField error={cancelForm.fieldErrors.code} />
          </SubmitForm>
        </>
      )}
      {!isCodeSent && (
        <p className="mt-2">
          First we send a code to your phone. Nothing is cancelled before you
          type it.
        </p>
      )}
      <SubmitForm
        form={requestForm}
        button={isCodeSent ? 'Send a new code' : 'Send code'}
        look={isCodeSent ? 'quiet' : 'normal'}
      />
      <Link to="/bookings" className={`mt-2 ${LINK}`}>
        Keep my ticket
      </Link>
    </section>
  );
}

/** Cancels a paid ticket, and shows before what goes back (R21.4, R22). */
export default function CancelPage() {
  const { id } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(id);
  const { data, error, reload } = useApi(
    isNumber ? `/bookings/${id}` : null,
    authorizedRequest,
  );
  const { names, error: namesError } = useNames();

  if (!isNumber) {
    return <BrokenLink />;
  }
  if (!data && [400, 404].includes(error?.status)) {
    return (
      <BrokenLink
        title="This link does not work"
        text="There is no such booking in this account."
      />
    );
  }
  if (!data || !names) {
    return <LoadState error={error ?? namesError} onRetry={error && reload} />;
  }

  const { booking } = data;
  const { cancellation, trip, seats, departureAt, totalPaisa } = booking;
  if (!cancellation) {
    return (
      <BrokenLink
        title="There is nothing to cancel"
        text="Only paid tickets can be cancelled."
      />
    );
  }
  if (cancellation.phase !== 'OPEN') {
    return <BrokenLink {...NO_CANCELLATION[cancellation.phase]} />;
  }

  const { from, to, className } = names(booking);
  const { from: trainFrom } = names({
    ...booking,
    from: cancellation.trainFrom,
  });

  return (
    <div className="mx-auto max-w-md">
      <PageHeading>Cancel ticket</PageHeading>
      <p className="mt-2">
        {trip.train.nameEn} ({trip.train.number}), {from} to {to},{' '}
        {formatDay(toDhakaDay(new Date(departureAt)))}
      </p>
      <p className="mt-1">
        {className}: {seats.map(({ label }) => label).join(', ')}
        {seats.length > 1 && '. All seats are cancelled together.'}
      </p>
      <Amounts totalPaisa={totalPaisa} cancellation={cancellation} />
      <p className="mt-2 text-sm text-slate-700">
        This amount is right until {formatMoment(cancellation.validUntil)}.
        After that, {cancellation.percent === 75 ? 'nothing goes' : 'less goes'}{' '}
        back.
      </p>
      <CancelForm
        id={booking.id}
        refundPaisa={cancellation.refundPaisa}
        onOutdated={reload}
      />
      <section className={CARD}>
        <h2 className="font-bold">Refund rules</h2>
        <Rules percent={cancellation.percent} />
        <p className="mt-2 text-sm text-slate-700">
          Times are counted from the train&apos;s departure from {trainFrom} at{' '}
          {formatMoment(cancellation.trainDepartureAt)}.
        </p>
        <p className="mt-2 text-sm text-slate-700">
          There is a minimum deduction for each seat: ৳40 for AC, ৳30 for First
          Class, ৳25 for Shovan and Shovan Chair. With less than 48 hours left,
          it is ৳40 for every class.
        </p>
        <p className="mt-2 text-sm text-slate-700">
          The money goes back the way you paid. In real life, this takes up to 8
          working days. In this simulation, it takes about 10 minutes.
        </p>
      </section>
    </div>
  );
}
