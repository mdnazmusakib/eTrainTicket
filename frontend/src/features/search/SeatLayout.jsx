import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';

function Place({ label }) {
  if (label === null) {
    // A door or a washroom. The empty space keeps the other seats in line.
    return <span className="block h-9 w-12" />;
  }
  return (
    <span className="flex h-9 w-12 items-center justify-center rounded-t-lg rounded-b border border-slate-500 bg-white text-xs font-medium tabular-nums">
      {label}
    </span>
  );
}

/**
 * The seats of one coach, only to look at. Free and booked seats, and choosing
 * a seat, come with the bookings (P4).
 *
 * @param {object} props
 * @param {string} props.code - coach class code
 * @param {string} props.name - the name people see
 */
export default function SeatLayout({ code, name }) {
  const { data, error } = useApi(`/coach-classes/${code}/layout`);

  if (!data) {
    return <LoadState error={error} />;
  }

  const { seatCount, aisleAfterColumn, gapsAfterRows, rows } = data.layout;
  return (
    <section className="mt-3 border-t border-slate-300 pt-3">
      <h3 className="font-bold">Seat layout: {name}</h3>
      <p className="mt-1 text-sm text-slate-600">
        One coach has {seatCount} places. This is only a picture: it does not
        show which seats are free, and you cannot choose a seat yet.
      </p>
      {/* For a screen reader it is one picture, not 60 single numbers. */}
      <div
        role="img"
        aria-label={`One ${name} coach with ${seatCount} places`}
        className="mx-auto mt-3 flex w-fit flex-col gap-2 rounded-xl border-2 border-slate-400 bg-slate-100 p-4"
      >
        {rows.map((row, rowIndex) => (
          <div
            key={rowIndex}
            className={`flex gap-2 ${gapsAfterRows.includes(rowIndex + 1) ? 'mb-6' : ''}`}
          >
            {row.map((label, column) => (
              <div
                key={column}
                className={column + 1 === aisleAfterColumn ? 'mr-6' : ''}
              >
                <Place label={label} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
