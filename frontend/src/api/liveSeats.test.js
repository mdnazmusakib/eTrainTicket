import { forgetSockets, openSocket } from '../../tests/fakeSocket';
import { fakeBackend } from '../../tests/fakeBackend';
import { RAHIM, session } from '../../tests/openApp';
import { watchSeats } from './liveSeats';

const realFetch = global.fetch;

describe('watchSeats', () => {
  let onChange;
  let close;

  beforeEach(() => {
    jest.useFakeTimers();
    fakeBackend({ 'POST /auth/refresh': () => session(RAHIM) });
    onChange = jest.fn();
    close = watchSeats(7, {
      onChange,
      onViewers: jest.fn(),
      onLive: jest.fn(),
    });
  });

  afterEach(() => {
    close();
    forgetSockets();
    jest.useRealTimers();
    global.fetch = realFetch;
  });

  const change = () => openSocket().receive('seats.changed');

  it('reports the first change at once, and then at most one per second', () => {
    change();
    jest.advanceTimersByTime(0);
    expect(onChange).toHaveBeenCalledTimes(1);

    for (let index = 0; index < 20; index += 1) {
      change();
    }
    jest.advanceTimersByTime(999);
    expect(onChange).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);

    // The last change is never lost.
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('gets a new token when the server refuses the line', async () => {
    const socket = openSocket();
    socket.active = false;

    socket.receive('connect_error', new Error('NOT_LOGGED_IN'));
    await jest.advanceTimersByTimeAsync(2_000);

    expect(socket.tokens.at(-1)).toBe('token-1');
    expect(socket.tokens).toHaveLength(2);
  });

  it('waits longer, and asks for no new token, when the user has too many pages open', async () => {
    const socket = openSocket();
    socket.active = false;

    socket.receive('connect_error', new Error('TOO_MANY_CONNECTIONS'));
    await jest.advanceTimersByTimeAsync(29_000);
    expect(socket.tokens).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1_000);

    expect(socket.tokens).toHaveLength(2);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('does not disturb Socket.IO while it tries again by itself', async () => {
    const socket = openSocket();

    socket.receive('connect_error', new Error('network'));
    await jest.advanceTimersByTimeAsync(10_000);

    expect(socket.tokens).toHaveLength(1);
  });

  it('reports nothing after the page has closed', () => {
    const socket = openSocket();
    change();

    close();
    jest.advanceTimersByTime(5_000);

    expect(socket.isClosed).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});
