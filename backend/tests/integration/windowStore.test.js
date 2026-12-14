const crypto = require('node:crypto');
const { once } = require('node:events');

const { connectRedis } = require('../../src/lib/redis');
const { createMemoryWindowStore } = require('../../src/lib/memoryWindowStore');
const { createRedisWindowStore } = require('../../src/lib/redisWindowStore');

// CI sets this to its own Redis. "npm run test:redis" sets it to yours.
const redisUrl = process.env.REDIS_URL_TEST;

if (process.env.CI && !redisUrl) {
  // WHY: in CI, a skipped Redis test would look like a passed one.
  throw new Error('REDIS_URL_TEST is missing in CI.');
}

const WINDOW = 60_000;
const START = Date.UTC(2026, 11, 14, 6);

/** The same tests for every store, so the in-memory one really behaves like Redis. */
function describeStore(getStore) {
  let key;
  const hit = (secondsLater, options) =>
    getStore().hit({
      key,
      limit: 2,
      windowMs: WINDOW,
      now: START + secondsLater * 1000,
      ...options,
    });

  beforeEach(() => {
    key = crypto.randomUUID();
  });

  it('allows requests up to the limit, and then says how long to wait', async () => {
    expect(await hit(0)).toBe(0);
    expect(await hit(10)).toBe(0);

    expect(await hit(15)).toBe(45_000);
  });

  it('slides: each old request makes room for one new one', async () => {
    await hit(0);
    await hit(50);

    expect(await hit(59.999)).toBe(1);
    expect(await hit(60)).toBe(0);
    expect(await hit(60)).toBe(50_000);
  });

  it('does not count refused requests', async () => {
    await hit(0);
    await hit(0);
    await hit(30);
    await hit(59);

    expect(await hit(60)).toBe(0);
  });

  it('counts two requests in the same millisecond as two', async () => {
    await hit(0);
    await hit(0);

    expect(await hit(0)).toBe(WINDOW);
  });

  it('counts each key alone', async () => {
    await hit(0);
    await hit(0);

    expect(await hit(0, { key: `${key}-other` })).toBe(0);
  });

  it('forgets a key after clear', async () => {
    await hit(0);
    await hit(0);

    await getStore().clear(key);

    expect(await hit(0)).toBe(0);
  });

  it('allows exactly 5 of 20 requests that arrive together', async () => {
    const answers = await Promise.all(
      Array.from({ length: 20 }, () => hit(0, { limit: 5 })),
    );

    expect(answers.filter((waitMs) => waitMs === 0)).toHaveLength(5);
  });
}

describe('window store in memory', () => {
  const store = createMemoryWindowStore();

  describeStore(() => store);

  it('keeps only the newest keys, so nobody can fill the memory', async () => {
    const smallStore = createMemoryWindowStore({ maxKeys: 2 });
    const hit = (key) =>
      smallStore.hit({ key, limit: 1, windowMs: WINDOW, now: START });

    await hit('a');
    await hit('b');
    await hit('c');

    expect(await hit('c')).toBeGreaterThan(0);
    expect(await hit('a')).toBe(0);
  });
});

const describeRedis = redisUrl ? describe : describe.skip;

describeRedis('window store in Redis (R15.1)', () => {
  // A new prefix for each run: it never touches the keys of the app.
  const prefix = `etrain:test:${crypto.randomUUID()}:`;
  let client;
  let store;

  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    client = connectRedis(redisUrl);
    await once(client, 'ready');
    store = createRedisWindowStore(client, prefix);
  });

  afterAll(async () => {
    for await (const keys of client.scanIterator({ MATCH: `${prefix}*` })) {
      if (keys.length > 0) {
        await client.del(keys);
      }
    }
    await client.close();
    jest.restoreAllMocks();
  });

  describeStore(() => store);

  it('lets Redis delete the list after the window', async () => {
    await store.hit({ key: 'ttl', limit: 2, windowMs: WINDOW, now: START });

    const timeLeft = await client.pTTL(`${prefix}ttl`);
    expect(timeLeft).toBeGreaterThan(0);
    expect(timeLeft).toBeLessThanOrEqual(WINDOW);
  });
});
