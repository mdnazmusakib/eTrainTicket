const { createSeatLock } = require('../../src/lib/seatLock');
const { createMemoryLockStore } = require('../helpers/lockStores');

const KEYS = ['seat:1:12:0'];

describe('seat lock (R30, BR-31)', () => {
  let store;

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    store = createMemoryLockStore();
  });

  afterEach(() => jest.restoreAllMocks());

  it('refuses the second user while the first one works, and opens after that', async () => {
    const { withLock } = createSeatLock({ store });

    await withLock(KEYS, async () => {
      await expect(withLock(KEYS, async () => 'second')).rejects.toMatchObject({
        status: 409,
        code: 'SEAT_TAKEN',
      });
    });

    expect(await withLock(KEYS, async () => 'second')).toBe('second');
  });

  it('opens the lock when the work fails', async () => {
    const { withLock } = createSeatLock({ store });
    const work = () => Promise.reject(new Error('simulated'));

    await expect(withLock(KEYS, work)).rejects.toThrow('simulated');

    expect(store.locks.size).toBe(0);
  });

  it.each([
    ['is down', () => Promise.reject(new Error('simulated: down'))],
    ['does not answer', () => new Promise(() => {})],
  ])('works without a lock when Redis %s', async (_, lock) => {
    const { withLock } = createSeatLock({
      store: { lock, unlock: jest.fn() },
      timeoutMs: 10,
    });

    expect(await withLock(KEYS, async () => 'done')).toBe('done');
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});
