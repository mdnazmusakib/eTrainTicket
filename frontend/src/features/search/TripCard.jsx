import { Link } from 'react-router';

import Card from '../../components/Card';
import ClockTime from '../../components/ClockTime';
import Tag from '../../components/Tag';
import TrainRating from '../../components/TrainRating';
import { formatDuration } from '../../lib/dates';
import { formatFare } from '../booking/bookingText';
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

/** One class of the train: what it costs, and how many seats are free. */
function ClassOption({ name, farePaisa, freeSeats, isChosen, to }) {
  return (
    <li>
      <Link
        to={to}
        className={`block h-full rounded-md border p-3 text-sm hover:border-brand ${
          isChosen ? 'border-brand bg-emerald-50' : 'border-line'
        }`}
      >
        <span className="block font-medium">{name}</span>
        <span className="block text-lg font-bold tabular-nums">
          {formatFare(farePaisa)}
        </span>
        <span
          className={`block ${freeSeats > 0 ? 'font-medium text-brand' : 'text-slate-600'}`}
        >
          {seatText(freeSeats)}
        </span>
        <span className="mt-2 block font-medium text-brand underline">
          Choose seats
        </span>
        {/* WHY text too: some people cannot see the difference in colour. */}
        {isChosen && <span className="block font-medium">Your class</span>}
      </Link>
    </li>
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
  const tags = [
    isHoliday && 'Holiday train',
    !isCancelled && !hasSeats && 'No seats available',
    !isCancelled && !hasClass && 'This class is not on this train',
  ].filter(Boolean);

  return (
    <Card
      as="li"
      className={`mt-4 gap-x-8 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] ${isCancelled ? 'text-slate-600' : ''}`}
    >
      <div>
        <h2 className="text-lg font-bold">
          <Link to={`/trains/${train.number}`} className="underline">
            {train.nameEn} ({train.number})
          </Link>
        </h2>
        <TrainRating rating={train.rating} />
        <div className="mt-3 flex items-center gap-3">
          <ClockTime moment={departureAt} day={day} />
          <span className="h-px w-4 bg-slate-400" />
          {/* Only for screen readers. The others see the line. */}
          <span className="sr-only">to</span>
          <ClockTime moment={arrivalAt} day={day} />
        </div>
        <p className="text-sm text-slate-600">
          {formatDuration(departureAt, arrivalAt)}
        </p>
        {tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {tags.map((text) => (
              <Tag key={text}>{text}</Tag>
            ))}
          </div>
        )}
        {isCancelled && (
          <p className="mt-3 font-bold text-danger">Cancelled by the railway</p>
        )}
      </div>
      {!isCancelled && (
        <div className="mt-4 lg:mt-0">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {classes.map((line) => (
              <ClassOption
                key={getLineKey(line)}
                {...line}
                name={getLineName(classNames[line.code], line.isExtra)}
                isChosen={line.code === chosenClass}
                to={toSeatsUrl(
                  trip.id,
                  { ...search, class: line.code, isExtra: line.isExtra },
                  area,
                )}
              />
            ))}
          </ul>
          {/* Earlier than one day before, it would only be confusing. */}
          {standing?.phase === 'OPEN' && (
            <Link
              to={toStandingUrl(trip.id, search, area)}
              className="mt-2 flex min-h-11 flex-wrap items-center gap-x-3 rounded-md border border-line px-3 py-2 text-sm hover:border-brand"
            >
              <span className="font-medium text-brand underline">
                Standing ticket, no seat
              </span>
              <span className="font-bold">
                {formatFare(standing.farePaisa)}
              </span>
              <span className="text-slate-600">
                {placeText(standing.freePlaces)}
              </span>
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}
