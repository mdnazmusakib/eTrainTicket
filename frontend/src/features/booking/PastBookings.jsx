import { useEffect, useRef, useState } from 'react';

import { authorizedRequest } from '../../api/session';
import LoadState from '../../components/LoadState';
import { useApi } from '../../hooks/useApi';
import BookingRow from './BookingRow';

function NextBookings({ after, names }) {
  const { data, error, reload } = useApi(
    `/bookings/past?after=${after}`,
    authorizedRequest,
  );

  return data ? (
    <PastBookings {...data} names={names} takesFocus />
  ) : (
    <LoadState error={error} onRetry={reload} />
  );
}

/**
 * Some past journeys, and a button for the next ones.
 *
 * WHY each part loads the one after it: when a new journey comes into the first
 * part, its last row changes, and the next part loads again. So no row is missing.
 *
 * @param {object} props
 * @param {object[]} props.past
 * @param {boolean} props.hasMorePast
 * @param {ReturnType<typeof import('../search/useNames').useNames>['names']} props.names
 * @param {boolean} [props.takesFocus] - The clicked button is gone, so the new rows get the focus.
 */
export default function PastBookings({ past, hasMorePast, names, takesFocus }) {
  const list = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const last = past.at(-1)?.id;

  useEffect(() => {
    if (takesFocus) {
      list.current.focus({ preventScroll: true });
    }
  }, [takesFocus]);

  return (
    <>
      <ul ref={list} tabIndex={-1}>
        {past.map((booking) => (
          <BookingRow key={booking.id} booking={booking} names={names} />
        ))}
      </ul>
      {hasMorePast && !isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="mt-4 min-h-11 cursor-pointer rounded-md border border-slate-400 bg-white px-6 py-2 font-medium"
        >
          Show more
        </button>
      )}
      {hasMorePast && isOpen && (
        <NextBookings key={last} after={last} names={names} />
      )}
    </>
  );
}
