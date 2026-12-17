import { io } from 'socket.io-client';

import { getAccessToken, refreshSession } from './session';

/** When many seats change together, the page loads the map once a second, not every time. */
const MIN_PAUSE_MS = 1_000;
const RETRY_MS = 2_000;
/** The user has too many seat pages open. It works again after one of them closes. */
const RETRY_TOO_MANY_MS = 30_000;

/**
 * Opens a line to the server, which says when seats of this trip have changed
 * (R13).
 *
 * @param {number} tripId
 * @param {object} listeners
 * @param {() => void} listeners.onChange - Also after every new connection, because messages may be lost before it (R13.2).
 * @param {(count: number) => void} listeners.onViewers - How many people look at this trip.
 * @param {(isLive: boolean) => void} listeners.onLive
 * @returns {() => void} Closes the line.
 */
export function watchSeats(tripId, { onChange, onViewers, onLive }) {
  // A function, so every new connection uses the newest token.
  const socket = io(__LIVE_URL__ || window.location.origin, {
    auth: (send) => send({ token: getAccessToken() }),
  });
  let isClosed = false;
  let retryTimer;
  let changeTimer = null;
  let lastChange = 0;

  function reportChange() {
    if (changeTimer !== null) {
      return;
    }
    const pause = Math.max(0, lastChange + MIN_PAUSE_MS - Date.now());
    changeTimer = setTimeout(() => {
      changeTimer = null;
      lastChange = Date.now();
      onChange();
    }, pause);
  }

  /** @param {boolean} needsToken - The server has refused the old token. */
  async function tryAgain(needsToken) {
    try {
      if (needsToken) {
        await refreshSession();
      }
    } catch (error) {
      if (error.status === 401) {
        return;
      }
    }
    if (!isClosed) {
      socket.connect();
    }
  }

  socket.on('connect', () => {
    onLive(true);
    // The server answers when it has started to send us the changes.
    socket.emit('watch', tripId, reportChange);
  });
  socket.on('seats.changed', reportChange);
  socket.on('viewers', onViewers);
  socket.on('disconnect', () => onLive(false));
  socket.on('connect_error', ({ message }) => {
    onLive(false);
    // "active" means: Socket.IO tries again by itself.
    if (!socket.active) {
      retryTimer = setTimeout(
        tryAgain,
        message === 'TOO_MANY_CONNECTIONS' ? RETRY_TOO_MANY_MS : RETRY_MS,
        message === 'NOT_LOGGED_IN',
      );
    }
  });

  return () => {
    isClosed = true;
    clearTimeout(retryTimer);
    clearTimeout(changeTimer);
    socket.close();
  };
}
