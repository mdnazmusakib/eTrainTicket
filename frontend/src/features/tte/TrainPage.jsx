import { useState } from 'react';
import { useParams } from 'react-router';

import BrokenLink from '../../components/BrokenLink';
import Card from '../../components/Card';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import TextLink from '../../components/TextLink';
import { formatMoment } from '../../lib/dates';
import { formatFare } from '../booking/bookingText';
import { useNames } from '../search/useNames';
import CoachSeats from './CoachSeats';
import GiveSeat from './GiveSeat';
import Passenger from './Passenger';
import TicketSearch from './TicketSearch';
import { describePosition } from './trainStatus';
import { useLiveApi } from './useLiveApi';

/** One train for the TTE: the position, the passengers and the tickets. */
export default function TrainPage() {
  const { tripId } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(tripId);
  const { data, error, reload } = useLiveApi(
    isNumber ? `/tte/trips/${tripId}` : null,
  );
  const { names, error: namesError } = useNames();
  const [sold, setSold] = useState(null);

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
  const status = describePosition(trip.position, nameOf);
  const giveSeat = {
    tripId: id,
    price,
    onSold: ({ name }, { seat }) => {
      setSold(`${name} has seat ${seat} now. You took ${price}.`);
      reload();
    },
  };

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>
        {train.nameEn} ({train.number})
      </PageHeading>
      <p className="mt-1">
        {nameOf(trip.from)} to {nameOf(trip.to)}, {formatMoment(departureAt)}
      </p>
      {error && <LoadState error={error} onRetry={reload} />}
      <Card as="section" className="mt-4">
        <h2 className="font-bold">Where is the train?</h2>
        <p role="status" className="mt-1">
          {status.stops}
        </p>
        <p className="mt-1 text-sm text-slate-700">
          {status.time}, by the timetable
        </p>
      </Card>

      {sold && (
        <p role="status" className="mt-2 font-medium text-brand">
          {sold}
        </p>
      )}
      <TicketSearch giveSeat={giveSeat} nameOf={nameOf} />

      <h2 className="mt-8 text-lg font-bold">Passengers without a seat</h2>
      {standing.length === 0 ? (
        <p className="mt-2">Nobody is standing on the train right now.</p>
      ) : (
        <ul>
          {standing.map((ticket) => (
            <Card as="li" key={ticket.bookingId} className="mt-3">
              <Passenger passenger={ticket.passenger} />
              <p className="mt-1 text-sm text-slate-700">
                {ticket.places[0]}. {nameOf(ticket.from)} to {nameOf(ticket.to)}
              </p>
              <GiveSeat
                {...giveSeat}
                ticket={ticket}
                toName={nameOf(ticket.to)}
              />
            </Card>
          ))}
        </ul>
      )}

      <CoachSeats
        tripId={id}
        coaches={coaches}
        names={names}
        nameOf={nameOf}
        version={data}
      />
      <TextLink to="/tte" className="mt-4">
        All trains
      </TextLink>
    </div>
  );
}
