import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';

import { useBackendHealth } from './useBackendHealth';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

/** A fake fetch that never answers, but fails when it is cancelled, like the real one. */
function createHangingFetch() {
  return jest.fn(
    (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
  );
}

describe('useBackendHealth', () => {
  it('cancels the request when the component leaves the page', () => {
    // Arrange
    global.fetch = createHangingFetch();
    const { unmount } = renderHook(() => useBackendHealth());
    const { signal } = global.fetch.mock.calls[0][1];
    expect(signal.aborted).toBe(false);

    // Act
    unmount();

    // Assert
    expect(signal.aborted).toBe(true);
  });

  it('does not show "offline" for a request it cancelled itself', async () => {
    // Arrange: StrictMode starts the effect, cleans it up, and starts it again.
    // So the first request is cancelled while the hook is still in use.
    global.fetch = createHangingFetch();

    // Act: act() waits until React has finished its work.
    const { result } = await act(async () =>
      renderHook(() => useBackendHealth(), { wrapper: StrictMode }),
    );

    // Assert
    expect(global.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(global.fetch.mock.calls[1][1].signal.aborted).toBe(false);
    expect(result.current).toBe('loading');
  });
});
