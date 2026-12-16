import { useEffect, useState } from 'react';

import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import SelectField from '../../components/SelectField';
import { useApi } from '../../hooks/useApi';
import Passenger from './Passenger';

function SeatRow({ seat, nameOf }) {
  const { label, state, passenger, from, to, free } = seat;

  return (
    <li className="flex gap-4 border-b border-slate-200 py-3 last:border-0">
      <span className="w-20 shrink-0 font-bold tabular-nums">{label}</span>
      <div className="min-w-0">
        {state === 'TAKEN' && (
          <>
            <Passenger passenger={passenger} />
            <p className="text-sm text-slate-700">
              {nameOf(from)} to {nameOf(to)}
            </p>
          </>
        )}
        {state === 'IN_PROGRESS' && <p>Somebody is paying for it now</p>}
        {state === 'EMPTY' && !free && <p>Empty now, but taken soon</p>}
        {free && (
          <p className="font-medium text-emerald-800">
            Free from {nameOf(free.from)}
            {free.until && ` to ${nameOf(free.until)}`}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * One coach, seat by seat: who sits there, and what is free from the next stop on
 * (R1.10).
 *
 * @param {object} props
 * @param {number} props.tripId
 * @param {{ id: number, code: string, class: string, isExtra: boolean }[]} props.coaches
 * @param {Function} props.names - see useNames
 * @param {(code: string) => string} props.nameOf - the name of a station
 * @param {object} props.version - new after every answer of the server: then we ask again too
 */
export default function CoachSeats({
  tripId,
  coaches,
  names,
  nameOf,
  version,
}) {
  const [coachId, setCoachId] = useState('');
  const { data, error, reload } = useApi(
    coachId ? `/tte/trips/${tripId}/coaches/${coachId}` : null,
    authorizedRequest,
  );

  useEffect(() => reload(), [version, reload]);

  return (
    <section>
      <h2 className="mt-8 text-lg font-bold">Seats and passengers</h2>
      <SelectField
        label="Coach"
        name="coach"
        value={coachId}
        onChange={(event) => setCoachId(event.target.value)}
      >
        <option value="">Choose a coach</option>
        {coaches.map((coach) => (
          <option key={coach.id} value={coach.id}>
            {coach.code},{' '}
            {names({ ...coach, from: '', to: '', isExtra: false }).className}
          </option>
        ))}
      </SelectField>
      {coachId && !data && <LoadState error={error} onRetry={reload} />}
      {data && (
        <ul
          aria-label={`Seats of coach ${data.coach.code}`}
          className="mt-4 rounded-lg border border-slate-300 bg-white px-4"
        >
          {data.coach.seats.map((seat) => (
            <SeatRow key={seat.seatNumber} seat={seat} nameOf={nameOf} />
          ))}
        </ul>
      )}
    </section>
  );
}
