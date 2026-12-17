import { getLineKey, getLineName } from '../search/classLines';
import { formatFare } from './bookingText';

function Choice({ isActive, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={`h-full min-h-11 w-full cursor-pointer rounded-md border-2 px-3 py-2 text-left text-sm ${
        isActive
          ? 'border-emerald-800 bg-emerald-800 text-white'
          : 'border-slate-300 bg-white hover:border-emerald-700'
      }`}
    >
      {children}
    </button>
  );
}

/**
 * All classes of this train, with the price and the free seats. XTRA coaches of
 * a class are their own choice.
 *
 * @param {object} props
 * @param {{ code: string, isExtra: boolean, farePaisa: number, freeSeats: number }[]} props.classes
 * @param {Record<string, string>} props.classNames - class code -> name
 * @param {import('../search/classLines').ClassLine} props.value
 * @param {(line: import('../search/classLines').ClassLine) => void} props.onChange
 */
export function ClassPicker({ classes, classNames, value, onChange }) {
  return (
    <ul
      aria-label="Class"
      className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4"
    >
      {classes.map((line) => (
        <li key={getLineKey(line)}>
          <Choice
            isActive={getLineKey(line) === getLineKey(value)}
            onClick={() => onChange(line)}
          >
            <span className="block font-medium">
              {getLineName(classNames[line.code], line.isExtra)}
            </span>
            <span className="block">{formatFare(line.farePaisa)}</span>
            <span className="block">{line.freeSeats} free</span>
          </Choice>
        </li>
      ))}
    </ul>
  );
}

/**
 * The coaches of the chosen class.
 *
 * @param {object} props
 * @param {{ id: number, code: string, freeSeats: number }[]} props.coaches
 * @param {{ id: number, code: string }} props.value
 * @param {(id: number) => void} props.onChange
 */
export function CoachPicker({ coaches, value, onChange }) {
  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold">Select coach</h2>
        <p className="text-sm font-medium text-emerald-800">
          {value.code} selected
        </p>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {coaches.map(({ id, code, freeSeats }) => (
          <li key={id}>
            <Choice isActive={id === value.id} onClick={() => onChange(id)}>
              <span className="block font-bold">{code}</span>
              <span className="block">{freeSeats} free</span>
            </Choice>
          </li>
        ))}
      </ul>
    </section>
  );
}
