import { useEffect, useState } from 'react';

import { watchSeats } from '../../api/liveSeats';

/**
 * Keeps a seat page up to date while it is open.
 *
 * @param {number} tripId
 * @param {() => void} onChange - Use a function that stays the same.
 * @returns {{ viewers: number, isLive: boolean }}
 */
export function useLiveSeats(tripId, onChange) {
  const [viewers, setViewers] = useState(0);
  // true at first: no warning while the line is opening.
  const [isLive, setIsLive] = useState(true);

  useEffect(
    () =>
      watchSeats(tripId, {
        onChange,
        onViewers: setViewers,
        onLive: setIsLive,
      }),
    [tripId, onChange],
  );

  return { viewers, isLive };
}
