import PageHeading from '../../components/PageHeading';
import {
  formatDay,
  formatDuration,
  formatTime,
  toDhakaDay,
} from '../../lib/dates';

/**
 * Train, stations, times, and the seats of one journey.
 *
 * @param {object} props
 * @param {string} props.step - what the user does on this page, for the browser tab
 * @param {{ number: number, nameEn: string }} props.train
 * @param {string} props.from - name of the station
 * @param {string} props.to
 * @param {string} props.departureAt
 * @param {string} props.arrivalAt
 * @param {string} props.className - the name people see, for example "Snigdha"
 * @param {{ label: string, coachCode?: string }[]} props.seats
 */
export default function JourneyCard({
  step,
  train,
  from,
  to,
  departureAt,
  arrivalAt,
  className,
  seats,
}) {
  const day = toDhakaDay(new Date(departureAt));
  // "KA-12" -> "KA". Coach codes have no "-".
  const coaches = [...new Set(seats.map(({ label }) => label.split('-')[0]))];

  return (
    <section className="rounded-lg border border-slate-300 bg-white p-4">
      <PageHeading
        title={`${step}, ${train.nameEn} (${train.number})`}
        className="text-xl font-bold"
      >
        {train.nameEn} ({train.number})
      </PageHeading>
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
          <dt className="text-slate-600">Seats</dt>
          <dd className="mt-1 flex flex-wrap gap-2 font-medium">
            {seats.length === 0
              ? 'None yet'
              : seats.map(({ label }) => (
                  <span
                    key={label}
                    className="rounded-full bg-slate-800 px-3 py-1 text-white tabular-nums"
                  >
                    {label}
                  </span>
                ))}
          </dd>
        </div>
      </dl>
    </section>
  );
}
