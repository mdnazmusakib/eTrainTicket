import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import { sellUpgrade, sendArrival } from '../../api/tte.api';
import BrokenLink from '../../components/BrokenLink';
import ConfirmButton from '../../components/ConfirmButton';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import { useApi } from '../../hooks/useApi';
import { useReturn } from '../../hooks/useReturn';
import { formatMoment } from '../../lib/dates';
import { formatFare } from '../booking/bookingText';
import { useNames } from '../search/useNames';
import CoachSeats from './CoachSeats';
import Passenger from './Passenger';
import TicketSearch from './TicketSearch';
import { CARD } from './look';
import { describePosition, describeTimetable } from './trainStatus';

/** The time comes, and passengers pay online, so the page looks again. */
const LOOK_AGAIN_MS = 20_000;

/** Where the train is, and the button for the next station (R8.5). */
function Position({ trip, nameOf, onChange }) {
  const { id, next } = trip;
  const nextName = next && nameOf(next.code);
  const isStart = next?.stopIndex === 0;

  return (
    <section className={CARD}>
      <h2 className="font-bold">Where is the train?</h2>
      <p role="status" className="mt-1">
        {describePosition(trip, nameOf)}
      </p>
      <p className="mt-1 text-sm text-slate-700">
        {describeTimetable(trip.timetable, nameOf)}
      </p>
      {next ? (
        <>
          <p className="mt-1 text-sm text-slate-700">
            {isStart ? 'Start' : 'Next station'}: {nextName}, by the timetable{' '}
            {formatMoment(next.plannedAt)}
          </p>
          <ConfirmButton
            // After the click, the next station starts with a closed question.
            key={next.stopIndex}
            button={
              isStart
                ? `The train has left ${nextName}`
                : `Arrived at ${nextName}`
            }
            question="Are you sure? Passengers without a seat get a message when a seat is free for them. Nobody can undo this."
            yes={isStart ? 'Yes, it has left' : 'Yes, arrived'}
            isDisabled={!next.isOpen}
            onConfirm={async () => {
              try {
                await sendArrival(id, next.stopIndex);
              } finally {
                onChange();
              }
            }}
          />
          {!next.isOpen && (
            <p className="mt-2 text-sm text-slate-700">
              You can press this from the time in the timetable on.
            </p>
          )}
        </>
      ) : (
        <p className="mt-1">This is the last station. The journey is over.</p>
      )}
    </section>
  );
}

/** A passenger without a seat, and the change for 50 taka in cash (R1.12). */
function StandingCard({ tripId, person, price, nameOf, onSold }) {
  const { bookingId, passenger, place, from, to, isPaying, freeSeat } = person;

  return (
    <li className={CARD}>
      <Passenger passenger={passenger} />
      <p className="mt-1 text-sm text-slate-700">
        {place}. {nameOf(from)} to {nameOf(to)}
      </p>
      {isPaying && (
        <p className="mt-2 font-medium text-amber-900">
          Is paying for a seat online right now. Please do not take money.
        </p>
      )}
      {!isPaying && !freeSeat && (
        <p className="mt-2 text-sm">
          No seat is free up to {nameOf(to)} right now.
        </p>
      )}
      {freeSeat && (
        <ConfirmButton
          button={`Give seat ${freeSeat} for ${price}`}
          question={`Have you taken ${price} in cash from ${passenger.name}?`}
          yes={`Yes, I have ${price}`}
          onConfirm={async () =>
            onSold(passenger, (await sellUpgrade(tripId, bookingId)).upgrade)
          }
        />
      )}
    </li>
  );
}

/** One train for the TTE: the position, the passengers and the tickets. */
export default function TrainPage() {
  const { tripId } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(tripId);
  const { data, error, reload } = useApi(
    isNumber ? `/tte/trips/${tripId}` : null,
    authorizedRequest,
  );
  useReturn(reload);
  const { names, error: namesError } = useNames();
  const [sold, setSold] = useState(null);

  useEffect(() => {
    const timer = setInterval(reload, LOOK_AGAIN_MS);

    return () => clearInterval(timer);
  }, [reload]);

  if (!isNumber || (!data && [400, 404].includes(error?.status))) {
    return (
      <BrokenLink
        title="This link does not work"
        text="There is no such train."
      />
    );
  }
  if (!data || !names) {
    return <LoadState error={error ?? namesError} onRetry={error && reload} />;
  }

  const { trip } = data;
  const { id, train, departureAt, standing, upgradePaisa, coaches } = trip;
  const nameOf = (code) => names({ ...trip, from: code }).from;
  const price = formatFare(upgradePaisa);

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>
        {train.nameEn} ({train.number})
      </PageHeading>
      <p className="mt-1">
        {nameOf(trip.from)} to {nameOf(trip.to)}, {formatMoment(departureAt)}
      </p>
      {error && <LoadState error={error} onRetry={reload} />}
      <Position trip={trip} nameOf={nameOf} onChange={reload} />

      <h2 className="mt-8 text-lg font-bold">Passengers without a seat</h2>
      {sold && (
        <p role="status" className="mt-2 font-medium text-emerald-800">
          {sold}
        </p>
      )}
      {standing.length === 0 ? (
        <p className="mt-2">Nobody is standing on the train right now.</p>
      ) : (
        <ul>
          {standing.map((person) => (
            <StandingCard
              key={person.bookingId}
              tripId={id}
              person={person}
              price={price}
              nameOf={nameOf}
              onSold={({ name }, { seat }) => {
                // The card of this passenger is gone after the next answer.
                setSold(`${name} has seat ${seat} now. You took ${price}.`);
                reload();
              }}
            />
          ))}
        </ul>
      )}

      <TicketSearch tripId={id} nameOf={nameOf} />
      <CoachSeats
        // After each station, other seats are free.
        key={trip.position}
        tripId={id}
        coaches={coaches}
        names={names}
        nameOf={nameOf}
        soldText={sold}
      />
      <Link
        to="/tte"
        className="mt-6 inline-flex min-h-11 items-center text-emerald-800 underline"
      >
        All trains
      </Link>
    </div>
  );
}
