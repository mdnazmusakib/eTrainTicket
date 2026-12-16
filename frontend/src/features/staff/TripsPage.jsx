import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import { cancelTrip } from '../../api/staffTrips.api';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { formatMoment } from '../../lib/dates';
import { countSeats, formatFare } from '../booking/bookingText';

const CARD = 'mt-4 rounded-lg border border-slate-300 bg-white p-4';
const BUTTON =
  'mt-4 min-h-11 w-full cursor-pointer rounded-md px-6 py-2 font-medium sm:w-auto';

const countBookings = (count) => `${count} booking${count === 1 ? '' : 's'}`;

/** The last step. It says what will happen, and asks for the reason. */
function CancelForm({ area, trip, onDone, onBack }) {
  const form = useSubmit(async ({ reason }) => {
    await cancelTrip(area, trip.id, reason);
    onDone();
  });

  return (
    <section className="mt-4 rounded-lg border-2 border-red-700 bg-red-50 p-4">
      <h3 className="text-lg font-bold">Cancel this train for everybody?</h3>
      <p className="mt-1">
        {trip.paidBookings > 0
          ? `${countSeats(trip.paidSeats)} in ${countBookings(trip.paidBookings)} will be cancelled, and ${formatFare(trip.paidPaisa)} goes back to the passengers. This is 100%, with the service charge.`
          : 'Nobody has a paid ticket for this train.'}
        {trip.holds > 0 &&
          ` ${countBookings(trip.holds)} without a payment will end.`}
      </p>
      <p className="mt-2 font-medium">You cannot undo this.</p>
      <SubmitForm form={form} button="Yes, cancel this train" look="danger">
        <TextField
          label="Reason"
          name="reason"
          hint="All passengers read it in an email and an SMS. For example: Flood near Feni."
          error={form.fieldErrors.reason}
          rows={2}
          minLength={5}
          maxLength={200}
        />
      </SubmitForm>
      <button
        type="button"
        onClick={onBack}
        disabled={form.isSending}
        className={`${BUTTON} border border-slate-400 bg-white`}
      >
        No, go back
      </button>
    </section>
  );
}

function CancelledNotice({ cancellation, paidBookings, holds }) {
  const { at, by, reason } = cancellation;
  const waiting = paidBookings + holds;

  return (
    <div role="status" className="mt-4 border-l-4 border-red-700 pl-3">
      <p className="font-bold text-red-700">This train is cancelled</p>
      <p className="mt-1 wrap-anywhere">Reason: {reason}</p>
      <p className="mt-1 text-sm text-slate-600">
        {formatMoment(at)}
        {by && `, by ${by}`}
      </p>
      {waiting > 0 && (
        <p className="mt-1">
          {countBookings(waiting)} still to cancel. This goes on by itself.
        </p>
      )}
    </div>
  );
}

function TripDetails({ area, trip, onChange }) {
  const [isAsking, setIsAsking] = useState(false);
  const { train, from, to, departureAt, cancellation, hasLeft } = trip;
  const rows = [
    ['Paid tickets', trip.paidSeats],
    ['Paid by the passengers', formatFare(trip.paidPaisa)],
    ['Bookings without a payment', trip.holds],
  ];

  return (
    <section aria-label="Found train" className={CARD}>
      <h2 className="text-lg font-bold">
        {train.nameEn} ({train.number})
      </h2>
      <p className="mt-1">
        {from} to {to}, leaves {formatMoment(departureAt)}
      </p>
      {cancellation ? (
        <CancelledNotice {...trip} />
      ) : (
        <dl className="mt-3">
          {rows.map(([name, value]) => (
            <div key={name} className="flex justify-between gap-4 py-1">
              <dt className="text-slate-600">{name}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {!cancellation && hasLeft && (
        <p className="mt-3 font-medium">
          This train has left its first station, so it cannot be cancelled.
        </p>
      )}
      {!cancellation && !hasLeft && !isAsking && (
        <button
          type="button"
          onClick={() => setIsAsking(true)}
          className={`${BUTTON} border border-red-700 bg-white text-red-700 hover:bg-red-50`}
        >
          Cancel this train
        </button>
      )}
      {!cancellation && !hasLeft && isAsking && (
        <CancelForm
          area={area}
          trip={trip}
          onDone={onChange}
          onBack={() => setIsAsking(false)}
        />
      )}
    </section>
  );
}

function FoundTrip({ area, query }) {
  const { data, error, reload } = useApi(
    `/${area}/trips?${query}`,
    authorizedRequest,
  );

  if (!data && [400, 404].includes(error?.status)) {
    return (
      <p role="status" className="mt-6">
        This train does not run on this day, or the day is not on sale yet.
      </p>
    );
  }
  if (!data) {
    return <LoadState error={error} onRetry={error && reload} />;
  }
  return (
    <>
      {error && <LoadState error={error} onRetry={reload} />}
      <TripDetails area={area} trip={data.trip} onChange={reload} />
    </>
  );
}

/**
 * The admin or the organizer finds one train on one day, and can cancel it
 * (R22.11).
 *
 * @param {{ area: 'admin' | 'organizer' }} props
 */
export default function TripsPage({ area }) {
  // In the URL, so a reload and the back button keep the train.
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? '';
  const train = params.get('train') ?? '';
  const query = new URLSearchParams({ date, train }).toString();

  function handleSubmit(event) {
    event.preventDefault();
    setParams([...new FormData(event.currentTarget)], { replace: true });
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>Trips</PageHeading>
      <p className="mt-2">
        Find a train on one day. You can cancel it until it leaves its first
        station.
      </p>
      {/* key: after the back button, the fields show the train of the URL. */}
      <form key={query} onSubmit={handleSubmit} className={`${CARD} pt-0`}>
        <TextField
          label="Date"
          name="date"
          type="date"
          hint="The day on which the train leaves its first station."
          defaultValue={date}
        />
        <TextField
          label="Train number"
          name="train"
          inputMode="numeric"
          pattern="[1-9][0-9]{0,4}"
          title="A train number, for example 701"
          defaultValue={train}
        />
        <button
          className={`${BUTTON} bg-emerald-800 text-white hover:bg-emerald-900`}
        >
          Find train
        </button>
      </form>
      {date && train && (
        <FoundTrip key={`trip ${query}`} area={area} query={query} />
      )}
    </div>
  );
}
