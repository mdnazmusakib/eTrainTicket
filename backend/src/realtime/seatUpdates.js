const { Server } = require('socket.io');

const { MAX_LIVE_CONNECTIONS } = require('../config/business');
const { AppError } = require('../lib/errors');
const { logger } = require('../lib/logger');

const roomOf = (tripId) => `trip:${tripId}`;
const userRoomOf = (userId) => `user:${userId}`;

/**
 * Keeps a line open to every seat page, and tells it when seats of its trip have
 * changed (R13, BR-29).
 *
 * WHY the message has no seats in it: the page then loads the seat map again. So
 * there is only one place that decides what a user sees, and a lost message can
 * never leave a wrong colour.
 *
 * @param {object} needs
 * @param {import('node:http').Server} needs.httpServer
 * @param {ReturnType<import('../services/auth.service').createAuthService>} needs.authService
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {string | null} [needs.allowedOrigin] the address of our website. Online,
 * the page opens this line directly to Render, because Vercel cannot pass it on.
 * null = do not check: on a PC, Vite passes it on.
 * @returns {import('socket.io').Server}
 */
function startSeatUpdates({
  httpServer,
  authService,
  events,
  allowedOrigin = null,
}) {
  const io = new Server(httpServer, {
    serveClient: false,
    // Our pages send only a small number. Larger messages are not from them.
    maxHttpBufferSize: 1_000,
    ...(allowedOrigin && {
      cors: { origin: allowedOrigin },
      // WHY also this: "cors" does not count for WebSockets. A page cannot change
      // its "Origin", the browser writes it.
      allowRequest: ({ headers }, done) =>
        done(null, headers.origin === allowedOrigin),
    }),
  });

  // Only logged-in users, like the seat map itself. WHY a token and no cookie:
  // another website could open this line with the cookies of the user.
  io.use(async (socket, next) => {
    try {
      const { id } = await authService.identify(socket.handshake.auth.token);
      socket.data.userId = id;

      // Every open connection needs memory, so one user cannot open thousands.
      // WHY join here already, and not after "connection": nothing runs between
      // the check and the join, so 12 pages at the same moment cannot all pass.
      // Socket.IO leaves the room by itself when the connection ends.
      const room = userRoomOf(id);
      if (io.sockets.adapter.rooms.get(room)?.size >= MAX_LIVE_CONNECTIONS) {
        next(new Error('TOO_MANY_CONNECTIONS'));
        return;
      }
      socket.join(room);
      next();
    } catch (error) {
      const isRefused = error instanceof AppError;
      if (!isRefused) {
        logger.error('The login of a live connection failed:', error);
      }
      next(new Error(isRefused ? 'NOT_LOGGED_IN' : 'TRY_LATER'));
    }
  });

  /** Tells a room how many different users are in it. One user may have 3 tabs. */
  async function sendViewers(tripId) {
    const sockets = await io.in(roomOf(tripId)).fetchSockets();
    const users = new Set(sockets.map(({ data }) => data.userId));

    io.to(roomOf(tripId)).emit('viewers', users.size);
  }

  io.on('connection', (socket) => {
    let watchedTripId = null;

    socket.on('watch', async (tripId, done) => {
      // One page shows one trip. So nobody can listen to all trains at once.
      if (!Number.isSafeInteger(tripId) || watchedTripId !== null) {
        return;
      }
      watchedTripId = tripId;
      await socket.join(roomOf(tripId));
      // The page loads the map again now. So it misses no change that came before.
      if (typeof done === 'function') {
        done();
      }
      await sendViewers(tripId);
    });

    socket.on('disconnect', () => {
      if (watchedTripId !== null) {
        sendViewers(watchedTripId);
      }
    });
  });

  events.on('seats.changed', ({ tripId }) =>
    io.to(roomOf(tripId)).emit('seats.changed'),
  );

  return io;
}

module.exports = { startSeatUpdates };
