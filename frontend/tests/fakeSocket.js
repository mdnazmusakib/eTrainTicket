/**
 * Replaces "socket.io-client" in all tests (see jest.config.js). Tests must not
 * need a running server.
 */
let sockets = [];

export function io(url, { auth }) {
  const listeners = {};
  const socket = {
    active: true,
    sent: [],
    tokens: [],
    isClosed: false,
    on(name, listener) {
      listeners[name] = listener;
    },
    emit(name, value, done) {
      socket.sent.push([name, value]);
      done?.();
    },
    /** Simulates a message from the server, or of the connection. */
    receive(name, value) {
      listeners[name]?.(value);
    },
    connect() {
      auth(({ token }) => socket.tokens.push(token));
    },
    close() {
      socket.isClosed = true;
    },
  };
  socket.connect();
  sockets.push(socket);

  return socket;
}

/** The line of the page that is open now. */
export const openSocket = () => sockets.findLast(({ isClosed }) => !isClosed);

export function forgetSockets() {
  sockets = [];
}
