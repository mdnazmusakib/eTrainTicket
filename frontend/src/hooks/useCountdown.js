import { useEffect, useState } from 'react';

const toSeconds = (ms) => Math.max(0, Math.ceil(ms / 1000));

/**
 * Counts down to 0.
 *
 * WHY it compares with the clock, and does not take away 1 every second: a
 * browser slows down timers in a hidden tab, and stops them while the PC sleeps.
 * The next tick then shows the right time again.
 *
 * Give the component another key when the time changes, for example after the
 * payment has started.
 *
 * @param {number} remainingMs - From the server, because the clock of the user may be wrong.
 * @param {() => void} onEnd - Called once at 0. Use a function that stays the same.
 * @returns {number} whole seconds
 */
export function useCountdown(remainingMs, onEnd) {
  const [secondsLeft, setSecondsLeft] = useState(toSeconds(remainingMs));

  useEffect(() => {
    const endsAt = Date.now() + remainingMs;
    const timer = setInterval(() => {
      const left = toSeconds(endsAt - Date.now());
      setSecondsLeft(left);
      if (left === 0) {
        clearInterval(timer);
        onEnd();
      }
    }, 250);

    return () => clearInterval(timer);
  }, [remainingMs, onEnd]);

  return secondsLeft;
}
