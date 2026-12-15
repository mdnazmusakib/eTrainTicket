import { io } from 'socket.io-client';

import { getAccessToken } from './session';

/** BEGINNER VERSION: opens a line, and reports every message. */
export function watchSeats(tripId, { onChange, onViewers, onLive }) {
  const socket = io({ auth: (send) => send({ token: getAccessToken() }) });

  socket.on('connect', () => {
    onLive(true);
    socket.emit('watch', tripId);
  });
  socket.on('seats.changed', onChange);
  socket.on('viewers', onViewers);
  socket.on('disconnect', () => onLive(false));

  return () => socket.close();
}
