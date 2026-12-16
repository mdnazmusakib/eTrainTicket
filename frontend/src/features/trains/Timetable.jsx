import TrainRating from '../../components/TrainRating';
import { formatPeriod } from '../../lib/dates';

// The position is the number in our data: 0 = Sunday.
const OFF_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** @returns {{ time: string, days: number }} "00:50+1" -> 00:50, 1 day later */
function parseTime(text) {
  const [time, days = '0'] = text.split('+');

  return { time, days: Number(days) };
}

/** @returns {string} for example "5 h 40 min", from "23:30" to "05:10+1" */
function getTravelTime(start, end) {
  const [from, to] = [start, end].map((text) => {
    const { time, days } = parseTime(text);
    const [hours, minutes] = time.split(':').map(Number);

    return (days * 24 + hours) * 60 + minutes;
  });

  return `${Math.floor((to - from) / 60)} h ${(to - from) % 60} min`;
}

function Time({ text }) {
  if (!text) {
    return <span className="text-slate-500">–</span>;
  }
  const { time, days } = parseTime(text);

  return (
    <>
      {time}
      {days > 0 && (
        <span className="block w-fit rounded bg-slate-200 px-1 text-xs whitespace-nowrap sm:ml-1 sm:inline">
          +{days} day
        </span>
      )}
    </>
  );
}

function Fact({ name, children }) {
  return (
    <div>
      <dt className="text-sm text-slate-600">{name}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

/**
 * The timetable and the route of one train (R20.1, R20.2).
 *
 * @param {object} props
 * @param {object} props.train - The answer of GET /api/trains/:number.
 */
export default function Timetable({ train }) {
  const { number, nameEn, nameBn, offDay, holiday, rating, stops } = train;
  const first = stops[0];
  const last = stops.at(-1);

  return (
    <article className="mt-6 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
      <header className="border-b border-slate-300 bg-emerald-50 p-4 sm:p-6">
        <h2 className="text-xl font-bold">
          {nameEn} ({number})
        </h2>
        <p lang="bn" className="text-slate-700">
          {nameBn}
        </p>
        {holiday && (
          <p className="mt-2 inline-block rounded bg-amber-100 px-2 py-1 text-sm font-medium text-amber-950">
            Holiday train
          </p>
        )}
        <TrainRating rating={rating} />
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Fact name="Route">
            {first.nameEn} to {last.nameEn}
          </Fact>
          <Fact name="Travel time">
            {getTravelTime(first.departure, last.arrival)}
          </Fact>
          <Fact name="Distance">
            {last.km} km, {stops.length} stations
          </Fact>
          {holiday ? (
            <Fact name="Runs only">
              {formatPeriod(holiday.firstDate, holiday.lastDate)}
            </Fact>
          ) : (
            <Fact name="Off day">
              {offDay === null
                ? 'Runs every day'
                : `Does not run on ${OFF_DAYS[offDay]}`}
            </Fact>
          )}
        </dl>
      </header>
      <table className="w-full text-left tabular-nums">
        <caption className="sr-only">All stops in route order</caption>
        <thead className="border-b border-slate-300 text-sm text-slate-600">
          <tr>
            {['Station', 'Arrives', 'Leaves'].map((title) => (
              <th key={title} scope="col" className="px-3 py-3 sm:px-6">
                {title}
              </th>
            ))}
            <th scope="col" className="px-3 py-3 text-right sm:px-6">
              km
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {stops.map((stop) => (
            <tr key={stop.code}>
              <th scope="row" className="px-3 py-3 font-medium sm:px-6">
                {stop.nameEn}{' '}
                <span
                  lang="bn"
                  className="block text-sm font-normal text-slate-600 sm:inline"
                >
                  {stop.nameBn}
                </span>
              </th>
              <td className="px-3 py-3 sm:px-6">
                <Time text={stop.arrival} />
              </td>
              <td className="px-3 py-3 sm:px-6">
                <Time text={stop.departure} />
              </td>
              <td className="px-3 py-3 text-right sm:px-6">{stop.km}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
