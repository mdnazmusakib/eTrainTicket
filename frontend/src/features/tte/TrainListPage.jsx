import { useState } from 'react';
import { Link } from 'react-router';

import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import TextField from '../../components/TextField';
import { formatMoment } from '../../lib/dates';
import { useNames } from '../search/useNames';
import { describePosition } from './trainStatus';
import { useLiveApi } from './useLiveApi';

function TrainCard({ trip, names }) {
  const { id, train, departureAt } = trip;
  const { from, to } = names(trip);
  const nameOf = (code) => names({ ...trip, from: code }).from;
  const status = describePosition(trip.position, nameOf);

  return (
    <li>
      <Link
        to={`/tte/trips/${id}`}
        className="mt-3 block rounded-lg border border-slate-300 bg-white p-4 hover:border-emerald-800"
      >
        <span className="block font-bold text-emerald-900 underline">
          {train.nameEn} ({train.number})
        </span>
        <span className="mt-1 block">
          {from} to {to}, {formatMoment(departureAt)}
        </span>
        <span className="mt-1 block text-sm font-medium text-slate-700">
          {status.stops}
        </span>
        <span className="mt-1 block text-sm text-slate-700">{status.time}</span>
      </Link>
    </li>
  );
}

/** The trains that are running now. Every TTE can open every train (BR-22). */
export default function TrainListPage() {
  const { data, error, reload } = useLiveApi('/tte/trips');
  const { names, error: namesError } = useNames();
  const [search, setSearch] = useState('');

  const found = (data?.trips ?? []).filter(({ train }) =>
    `${train.nameEn} ${train.number}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>TTE portal</PageHeading>
      <p className="mt-2">
        For the person who checks the tickets on the train. Open your train to
        check tickets, to see free seats, and to give a seat to a passenger who
        stands.
      </p>
      <p className="mt-2 text-sm text-slate-700">
        You see all trains that are running now. The timetable says where they
        are, and the page updates by itself.
      </p>
      {data && names ? (
        <>
          <TextField
            label="Find a train"
            name="train"
            type="search"
            autoComplete="off"
            hint="Name or number, for example 703"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {found.length === 0 ? (
            <p role="status" className="mt-4">
              {search
                ? 'No running train has this name or number.'
                : 'No train is running right now.'}
            </p>
          ) : (
            <ul>
              {found.map((trip) => (
                <TrainCard key={trip.id} trip={trip} names={names} />
              ))}
            </ul>
          )}
        </>
      ) : (
        <LoadState error={error ?? namesError} onRetry={error && reload} />
      )}
    </div>
  );
}
