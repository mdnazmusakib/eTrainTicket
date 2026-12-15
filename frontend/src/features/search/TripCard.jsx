import { Link } from 'react-router';

import { formatDuration, formatTime } from '../../lib/dates';
import SeatLayout from './SeatLayout';

function seatText(count) {
  if (count === 0) {
    return 'No seats';
  }
  return count === 1 ? '1 seat free' : `${count} seats free`;
}

function Tag({ children }) {
  return (
    <p className="mt-2 inline-block rounded bg-amber-100 px-2 py-1 text-sm font-medium text-amber-950">
      {children}
    </p>
  );
}

/**
 * One train of the results: times, and the fare and free seats of every class.
 *
 * @param {object} props
 * @param {object} props.trip - One trip of GET /api/trips.
 * @param {string} props.day - The day of the search.
 * @param {string} props.chosenClass
 * @param {Record<string, string>} props.classNames - class code -> name
 * @param {boolean} props.isOpen - Is the seat layout of this train open?
 * @param {() => void} props.onToggle - Opens or closes the seat layout.
 * @param {(code: string) => void} props.onChooseClass
 */
export default function TripCard({
  trip,
  day,
  chosenClass,
  classNames,
  isOpen,
  onToggle,
  onChooseClass,
}) {
  const { train, departureAt, arrivalAt, classes } = trip;
  const hasSeats = classes.some(({ freeSeats }) => freeSeats > 0);
  const hasClass = classes.some(({ code }) => code === chosenClass);

  return (
    <li className="mt-4 rounded-md border border-slate-300 bg-white p-4">
      <h2 className="text-lg font-bold">
        <Link to={`/trains/${train.number}`} className="underline">
          {train.nameEn} ({train.number})
        </Link>
      </h2>
      <p className="mt-1">
        <span className="font-medium">{formatTime(departureAt, day)}</span> to{' '}
        <span className="font-medium">{formatTime(arrivalAt, day)}</span>,{' '}
        {formatDuration(departureAt, arrivalAt)}
      </p>
      <div className="flex flex-wrap gap-2">
        {!hasSeats && <Tag>No seats available</Tag>}
        {!hasClass && <Tag>This class is not on this train</Tag>}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {classes.map(({ code, farePaisa, freeSeats }) => (
          <li key={code}>
            <button
              aria-pressed={code === chosenClass}
              onClick={() => onChooseClass(code)}
              className={`flex h-full w-full cursor-pointer flex-col rounded-md border-2 p-2 text-left text-sm ${
                code === chosenClass
                  ? 'border-emerald-800 bg-emerald-50'
                  : 'border-slate-300 hover:border-emerald-700'
              }`}
            >
              <span className="block font-medium">{classNames[code]}</span>
              {/* Fares are always whole taka (BR-24). */}
              <span className="block">৳{farePaisa / 100}</span>
              <span className="block text-slate-600">
                {seatText(freeSeats)}
              </span>
              {/* WHY text too: some people cannot see the difference in colour. */}
              {code === chosenClass && (
                <span className="block font-medium text-emerald-800">
                  Your class
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {hasClass && (
        <button
          aria-expanded={isOpen}
          onClick={onToggle}
          className="mt-3 min-h-11 cursor-pointer font-medium text-emerald-800 underline"
        >
          {isOpen ? 'Hide seat layout' : 'Show seat layout'}
        </button>
      )}
      {hasClass && isOpen && (
        <SeatLayout code={chosenClass} name={classNames[chosenClass]} />
      )}
    </li>
  );
}
