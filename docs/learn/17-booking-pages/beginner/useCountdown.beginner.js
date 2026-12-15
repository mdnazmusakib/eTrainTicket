import { useEffect, useState } from 'react';

/** BEGINNER VERSION: takes away 1 every second. */
export function useCountdown(remainingMs, onEnd) {
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(remainingMs / 1000));

  useEffect(() => {
    if (secondsLeft === 0) {
      onEnd();
      return undefined;
    }
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);

    return () => clearTimeout(timer);
  }, [secondsLeft, onEnd]);

  return secondsLeft;
}
