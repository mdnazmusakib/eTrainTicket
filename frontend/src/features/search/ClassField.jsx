import { useId } from 'react';

import { toMessage } from '../../api/errorMessage';

/** Says what to do, or describes the chosen class (R6.3). */
function getNote({ isReady, trips, error, chosen }) {
  if (!isReady) {
    return 'Choose From, To and the date first.';
  }
  if (error) {
    return toMessage(error);
  }
  if (!trips) {
    return 'Loading the classes...';
  }
  if (trips.length === 0) {
    return 'No train runs between these stations on this day. Please choose another day.';
  }
  return chosen?.description ?? 'These classes run on this route on this day.';
}

/**
 * The class dropdown. It opens only when the route and the day are known, and
 * shows only the classes of these trains (BR-12).
 *
 * @param {object} props
 * @param {boolean} props.isReady - From, To and the date are chosen.
 * @param {{ classes: { code: string }[] }[]} [props.trips] - undefined while loading
 * @param {Error} [props.error]
 * @param {{ code: string, displayName: string, description: string }[]} props.coachClasses
 * @param {string} props.value
 * @param {(code: string) => void} props.onChange
 */
export default function ClassField({ coachClasses, value, onChange, ...load }) {
  const id = useId();
  const codes = new Set(
    load.trips?.flatMap(({ classes }) => classes.map(({ code }) => code)),
  );
  const options = coachClasses.filter(({ code }) => codes.has(code));
  const chosen = options.find(({ code }) => code === value);

  return (
    <div className="mt-4">
      <label htmlFor={id} className="block font-medium">
        Class
      </label>
      <select
        id={id}
        required
        disabled={options.length === 0}
        aria-describedby={`${id}-note`}
        value={chosen ? value : ''}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 min-h-11 w-full rounded-md border border-slate-500 bg-white px-3 py-2 disabled:bg-slate-200 disabled:text-slate-600"
      >
        <option value="">Choose a class</option>
        {options.map(({ code, displayName }) => (
          <option key={code} value={code}>
            {displayName}
          </option>
        ))}
      </select>
      <p
        id={`${id}-note`}
        aria-live="polite"
        className="mt-1 text-sm text-slate-600"
      >
        {getNote({ ...load, chosen })}
      </p>
    </div>
  );
}
