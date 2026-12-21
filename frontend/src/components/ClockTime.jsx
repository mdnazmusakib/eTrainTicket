import { formatTime } from '../lib/dates';

/** "05:10" is as long in every time. Behind it is only "(+1 day)". */
const CLOCK_LENGTH = 5;

/**
 * A departure or an arrival: the time is big, and "(+1 day)" is small.
 *
 * @param {object} props
 * @param {string} props.moment - for example "2026-12-20T01:00:00.000Z"
 * @param {string} props.day - the day of the journey, for example "2026-12-20"
 */
export default function ClockTime({ moment, day }) {
  const text = formatTime(moment, day);

  return (
    <span className="block text-xl font-bold tabular-nums">
      {text.slice(0, CLOCK_LENGTH)}
      <span className="text-sm font-medium">{text.slice(CLOCK_LENGTH)}</span>
    </span>
  );
}
