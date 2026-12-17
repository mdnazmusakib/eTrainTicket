import {
  formatDay,
  formatDuration,
  formatTime,
  toDhakaDay,
} from '../../lib/dates';

/**
 * Stations, times, class and seats of one journey.
 *
 * @param {object} props
 * @param {string} props.from - name of the station
 * @param {string} props.to
 * @param {string} props.departureAt
 * @param {string} props.arrivalAt
 * @param {string} props.className - the name people see, for example "Snigdha"
 * @param {{ label: string }[]} props.seats
 * @param {boolean} [props.isStanding] - the passenger has a coach, but no seat
 */
export default function JourneyDetails({
  from,
  to,
  departureAt,
  arrivalAt,
  className,
  seats,
  isStanding = false,
}) {
  const day = toDhakaDay(new Date(departureAt));
  // "KA-12" -> "KA", "XTRA-KA-12" -> "XTRA-KA", and "Standing, coach KA" -> "KA".
  const coaches = [
    ...new Set(
      seats.map(
        ({ label }) =>
          label.match(/^(?:Standing, coach )?((?:XTRA-)?[^-]+)/)[1],
      ),
    ),
  ];
  const nothingYet = isStanding ? 'No seat, standing only' : 'None yet';

  return (
    <>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p>
          <span className="block text-sm text-slate-600">From</span>
          <span className="block font-bold">{from}</span>
          <span className="block tabular-nums">
            {formatTime(departureAt, day)}
          </span>
        </p>
        <p className="border-t-2 border-emerald-800 pt-1 text-center text-sm text-slate-600">
          {formatDuration(departureAt, arrivalAt)}
        </p>
        <p className="text-right">
          <span className="block text-sm text-slate-600">To</span>
          <span className="block font-bold">{to}</span>
          <span className="block tabular-nums">
            {formatTime(arrivalAt, day)}
          </span>
        </p>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-200 pt-3 text-sm">
        <div>
          <dt className="text-slate-600">Date</dt>
          <dd className="font-medium">{formatDay(day)}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Class</dt>
          <dd className="font-medium">{className}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Coach</dt>
          <dd className="font-medium">{coaches.join(', ') || 'None yet'}</dd>
        </div>
        <div className="col-span-3">
          <dt className="text-slate-600">{isStanding ? 'Place' : 'Seats'}</dt>
          <dd className="mt-1 flex flex-wrap gap-2 font-medium">
            {seats.length === 0
              ? nothingYet
              : seats.map(({ label }) => (
                  <span
                    key={label}
                    // Printers leave out background colors: white on white.
                    className="rounded-full bg-slate-800 px-3 py-1 text-white tabular-nums print:border print:bg-white print:text-black"
                  >
                    {label}
                  </span>
                ))}
          </dd>
        </div>
      </dl>
    </>
  );
}
