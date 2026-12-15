import { isChosen } from './seatSelection';

/**
 * The look and the words of every state (R26, BR-44). WHY a sign too: some people
 * cannot see the difference between green and orange.
 */
const STATES = {
  FREE: {
    text: 'Available',
    sign: null,
    style: 'border-slate-500 bg-white text-slate-900 hover:border-emerald-700',
  },
  CHOSEN: {
    text: 'Selected',
    sign: '✓',
    style: 'border-slate-900 bg-slate-800 text-white',
  },
  IN_PROGRESS: {
    text: 'In progress',
    sign: '…',
    style: 'border-green-700 bg-green-400 text-slate-950',
  },
  BOOKED: {
    text: 'Booked',
    sign: '×',
    style: 'border-orange-700 bg-orange-400 text-slate-950',
  },
};

function Sign({ children }) {
  return (
    <span aria-hidden="true" className="block text-xs leading-none">
      {children}
    </span>
  );
}

/** What the colours mean. */
export function Legend() {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {Object.entries(STATES).map(([state, { text, sign, style }]) => (
        <li key={state} className="flex items-center gap-2">
          <span
            className={`flex size-6 items-center justify-center rounded border-2 ${style}`}
          >
            <Sign>{sign}</Sign>
          </span>
          {text}
        </li>
      ))}
    </ul>
  );
}

function Seat({ label, state, isMine, isDisabled, onClick }) {
  const { text, sign, style } = STATES[state];

  return (
    <button
      type="button"
      // For a screen reader: "KA-12, Booked".
      aria-label={`${label}, ${isMine ? 'held by you' : text}`}
      aria-pressed={state === 'CHOSEN'}
      disabled={isDisabled}
      onClick={onClick}
      className={`flex size-full flex-col items-center justify-center rounded-t-lg rounded-b border-2 text-xs font-medium tabular-nums ${style} ${
        isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      {label}
      {/* Both are dark (BR-44), so the word shows which ones are held already. */}
      {sign && <Sign>{isMine ? 'held' : sign}</Sign>}
    </button>
  );
}

/**
 * The seats of one coach. It only draws what the server says, and never decides
 * by itself if a seat is free (R13.3).
 *
 * @param {object} props
 * @param {{ aisleAfterColumn: number, gapsAfterRows: number[], rows: ({ seatNumber: number, place: string } | null)[][] }} props.layout
 * @param {{ id: number, code: string, takenSeats: Record<number, string> }} props.coach
 * @param {import('./seatSelection').ChosenSeat[]} props.seats - The chosen ones.
 * @param {boolean} props.isOnSale - false = only to look at
 * @param {(seat: import('./seatSelection').ChosenSeat) => void} props.onToggle
 */
export default function SeatGrid({ layout, coach, seats, isOnSale, onToggle }) {
  const { aisleAfterColumn, gapsAfterRows, rows } = layout;
  // Berths have long names, for example "KHA-UP-18", but only two in a row.
  const width = rows[0].length > 2 ? 'w-14' : 'w-24';

  function renderPlace({ seatNumber, place }) {
    const seat = {
      coachId: coach.id,
      coachCode: coach.code,
      seatNumber,
      label: `${coach.code}-${place}`,
    };
    const taken = coach.takenSeats[seatNumber];
    const isMine = taken === 'MINE';
    const state =
      isMine || (!taken && isChosen(seats, seat))
        ? 'CHOSEN'
        : (taken ?? 'FREE');

    return (
      <Seat
        label={seat.label}
        state={state}
        isMine={isMine}
        isDisabled={Boolean(taken) || !isOnSale}
        onClick={() => onToggle(seat)}
      />
    );
  }

  return (
    <div
      role="group"
      aria-label={`Seats of coach ${coach.code}`}
      className="mx-auto mt-3 flex w-fit flex-col gap-1.5 rounded-xl border-2 border-slate-400 bg-slate-100 p-3"
    >
      {rows.map((row, rowIndex) => (
        <div
          key={rowIndex}
          className={`flex gap-1.5 ${gapsAfterRows.includes(rowIndex + 1) ? 'mb-6' : ''}`}
        >
          {row.map((place, column) => (
            // An empty place is a door or a washroom. It keeps the others in line.
            <div
              key={column}
              className={`h-11 ${width} ${column + 1 === aisleAfterColumn ? 'mr-4' : ''}`}
            >
              {place && renderPlace(place)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
