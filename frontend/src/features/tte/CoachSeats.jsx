import { useEffect, useState } from 'react';

import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import SelectField from '../../components/SelectField';
import { useApi } from '../../hooks/useApi';
import Passenger from './Passenger';

function SeatRow({ seat, nameOf }) {
  const { label, state, passenger, from, to, freeUntil } = seat;

  return (
    <li className="flex gap-4 border-b border-slate-200 py-3 last:border-0">
      <span className="w-20 shrink-0 font-bold tabular-nums">{label}</span>
      {state === 'TAKEN' ? (
        <div className="min-w-0">
          <Passenger passenger={passenger} />
          <p className="text-sm text-slate-700">
            {nameOf(from)} to {nameOf(to)}
          </p>
        </div>
      ) : (
        <span className="text-slate-700">
          {state === 'IN_PROGRESS'
            ? 'Somebody is paying for it now'
            : `Free${freeUntil ? ` until ${nameOf(freeUntil)}` : ''}`}
        </span>
      )}
    </li>
  );
}

/**
 * The passengers of one coach, seat by seat (R1.10).
 *
 * @param {object} props
 * @param {number} props.tripId
 * @param {{ id: number, code: string, class: string, isExtra: boolean }[]} props.coaches
 * @param {Function} props.names - see useNames
 * @param {(code: string) => string} props.nameOf - the name of a station
 * @param {string | null} props.soldText - changes after every sale: then we ask again
 */
export default function CoachSeats({
  tripId,
  coaches,
  names,
  nameOf,
  soldText,
}) {
  const [coachId, setCoachId] = useState('');
  const { data, error, reload } = useApi(
    coachId ? `/tte/trips/${tripId}/coaches/${coachId}` : null,
    authorizedRequest,
  );

  useEffect(() => reload(), [soldText, reload]);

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
