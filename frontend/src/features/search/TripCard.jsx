import { Link } from 'react-router';

import TrainRating from '../../components/TrainRating';
import { formatDuration, formatTime } from '../../lib/dates';
import { getLineKey, getLineName } from './classLines';
import { toSeatsUrl, toStandingUrl } from './searchUrls';
import { useSalesArea } from './useSalesArea';

function seatText(count) {
  if (count === 0) {
    return 'No seats';
  }
  return count === 1 ? '1 seat free' : `${count} seats free`;
}

function placeText(count) {
  if (count === 0) {
    return 'No places';
  }
  return count === 1 ? '1 place free' : `${count} places free`;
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
 * @param {import('./searchUrls').Search} props.search
 * @param {Record<string, string>} props.classNames - class code -> name
 */
export default function TripCard({ trip, search, classNames }) {
  const { train, departureAt, arrivalAt, classes, isCancelled, isHoliday } =
    trip;
  const { standing } = trip;
  const area = useSalesArea();
  const { date: day, class: chosenClass } = search;
  const hasSeats = classes.some(({ freeSeats }) => freeSeats > 0);
  const hasClass = classes.some(({ code }) => code === chosenClass);

  return (
    <li
      className={`mt-4 rounded-md border border-slate-300 p-4 ${isCancelled ? 'bg-slate-200 text-slate-700' : 'bg-white'}`}
    >
      <h2 className="text-lg font-bold">
        <Link to={`/trains/${train.number}`} className="underline">
          {train.nameEn} ({train.number})
        </Link>
      </h2>
      {isHoliday && <Tag>Holiday train</Tag>}
      <TrainRating rating={train.rating} />
      <p className="mt-1">
        <span className="font-medium">{formatTime(departureAt, day)}</span> to{' '}
        <span className="font-medium">{formatTime(arrivalAt, day)}</span>,{' '}
        {formatDuration(departureAt, arrivalAt)}
      </p>
      {isCancelled && (
        <p className="mt-2 font-bold text-red-800">Cancelled by the railway</p>
      )}
      {!isCancelled && (
        <>
          <div className="flex flex-wrap gap-2">
            {!hasSeats && <Tag>No seats available</Tag>}
            {!hasClass && <Tag>This class is not on this train</Tag>}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {classes.map(({ code, isExtra, farePaisa, freeSeats }) => (
              <li key={getLineKey({ code, isExtra })}>
                <Link
                  to={toSeatsUrl(
                    trip.id,
                    { ...search, class: code, isExtra },
                    area,
                  )}
                  className={`flex h-full w-full flex-col rounded-md border-2 p-2 text-left text-sm ${
                    code === chosenClass
                      ? 'border-emerald-800 bg-emerald-50'
                      : 'border-slate-300 hover:border-emerald-700'
                  }`}
                >
                  <span className="block font-medium">
                    {getLineName(classNames[code], isExtra)}
                  </span>
                  {/* Fares are always whole taka (BR-24). */}
                  <span className="block">৳{farePaisa / 100}</span>
                  <span className="block text-slate-600">
                    {seatText(freeSeats)}
                  </span>
                  <span className="mt-1 block font-medium text-emerald-800 underline">
                    Choose seats
                  </span>
                  {/* WHY text too: some people cannot see the difference in colour. */}
                  {code === chosenClass && (
                    <span className="block font-medium">Your class</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {/* Earlier than one day before, it would only be confusing. */}
          {standing?.phase === 'OPEN' && (
            <p className="mt-3 text-sm">
              <Link
                to={toStandingUrl(trip.id, search, area)}
                className="inline-flex min-h-11 flex-wrap items-center gap-x-2 rounded-md border-2 border-slate-300 px-3 py-2 hover:border-emerald-700"
              >
                <span className="font-medium text-emerald-800 underline">
                  Standing ticket, no seat
                </span>
                <span>৳{standing.farePaisa / 100}</span>
                <span className="text-slate-600">
                  {placeText(standing.freePlaces)}
                </span>
              </Link>
            </p>
          )}
        </>
      )}
    </li>
  );
}
