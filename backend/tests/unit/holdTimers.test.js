const { createEventBus } = require('../../src/events/eventBus');
const { startHoldTimers } = require('../../src/realtime/holdTimers');

const MINUTE = 60_000;

describe('hold timers (R3.4)', () => {
  let events;
  let expireOverdue;

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-14T06:00:00Z') });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    events = createEventBus();
    expireOverdue = jest.fn(async () => 1);
    startHoldTimers({
      events,
      bookingLifecycle: { expireOverdue },
      now: () => new Date(),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const saveHold = (minutes) =>
    events.emit('hold.saved', {
      tripId: 7,
      expiresAt: new Date(Date.now() + minutes * MINUTE),
    });

  it('ends a hold at most one second after its time, and not before', () => {
    saveHold(8);

    jest.advanceTimersByTime(8 * MINUTE);
    expect(expireOverdue).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_000);

    expect(expireOverdue).toHaveBeenCalledTimes(1);
    expect(expireOverdue).toHaveBeenCalledWith({ tripId: 7 });
  });

  it('never stops the server when the database has a problem', async () => {
    expireOverdue.mockRejectedValue(new Error('simulated'));

    saveHold(8);
    await jest.advanceTimersByTimeAsync(9 * MINUTE);

    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe('event bus', () => {
  it('goes on when a listener fails: the booking is already saved', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const events = createEventBus();
    const second = jest.fn();
    events.on('seats.changed', () => {
      throw new Error('simulated');
    });
    events.on('seats.changed', second);

    events.emit('seats.changed', { tripId: 1 });

    expect(second).toHaveBeenCalledWith({ tripId: 1 });
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});
