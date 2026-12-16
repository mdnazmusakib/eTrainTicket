import { act } from '@testing-library/react';

/**
 * Moves the fake clock, and lets the page react. For tests with jest.useFakeTimers.
 *
 * WHY not advanceTimersByTimeAsync: after each timer, it waits for a real one. On
 * Windows, that is 16 ms. The countdown has 4 timers a second, so one minute took
 * 4 real seconds, and Jest stops a test after some seconds.
 *
 * @param {number} ms
 */
export const wait = (ms) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
