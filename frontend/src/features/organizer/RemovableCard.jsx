import { useState } from 'react';

import { toMessage } from '../../api/errorMessage';
import { formatDay } from '../../lib/dates';

export const CARD = 'mt-4 rounded-lg border border-slate-300 bg-white p-4';

export const countCoaches = (count) =>
  `${count} coach${count === 1 ? '' : 'es'}`;

/**
 * One thing that the organizer has added for a period, with a button to remove it.
 *
 * @param {object} props
 * @param {string} props.title
 * @param {string} props.removeLabel - What the button removes, for screen readers.
 * @param {() => Promise<void>} props.onRemove
 * @param {string[]} props.busyDates - Days with passengers.
 * @param {string | false} props.removedText - Shown when only a rest is left.
 * @param {import('react').ReactNode} props.children
 */
export default function RemovableCard({
  title,
  removeLabel,
  onRemove,
  busyDates,
  removedText,
  children,
}) {
  const [error, setError] = useState(null);
  const [isSending, setIsSending] = useState(false);

  async function remove() {
    setError(null);
    setIsSending(true);
    try {
      await onRemove();
    } catch (caught) {
      setError(caught);
    } finally {
      // The card stays when there are passengers.
      setIsSending(false);
    }
  }

  return (
    <li className={CARD}>
      <h3 className="font-bold">{title}</h3>
      {children}
      {busyDates.length > 0 && (
        <p className="mt-1 text-sm text-slate-700">
          Days with passengers: {busyDates.map(formatDay).join(', ')}
        </p>
      )}
      {removedText && (
        <p className="mt-1 text-sm font-medium text-amber-900">{removedText}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 font-medium text-red-700">
          {toMessage(error)}
        </p>
      )}
      <button
        type="button"
        disabled={isSending}
        onClick={remove}
        aria-label={removeLabel}
        className="mt-3 min-h-11 cursor-pointer rounded-md border border-red-700 bg-white px-6 py-2 font-medium text-red-700 hover:bg-red-50 disabled:cursor-default disabled:opacity-60"
      >
        {isSending ? 'Please wait...' : 'Remove'}
      </button>
    </li>
  );
}
