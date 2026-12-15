const crypto = require('node:crypto');
const { once } = require('node:events');

const { connectRedis } = require('../../src/lib/redis');
const { createRedisLockStore } = require('../../src/lib/redisLockStore');
const { createMemoryLockStore } = require('../helpers/lockStores');

// CI sets this to its own Redis. "npm run test:redis" sets it to yours.
const redisUrl = process.env.REDIS_URL_TEST;

if (process.env.CI && !redisUrl) {
  // WHY: in CI, a skipped Redis test would look like a passed one.
  throw new Error('REDIS_URL_TEST is missing in CI.');
}

/** The same tests for both stores, so the one in the tests really behaves like Redis. */
function describeStore(getStore) {
  let seat;
  const lock = (token, ...numbers) =>
    getStore().lock({
      keys: numbers.map((number) => `${seat}:${number}`),
      token,
      ms: 5_000,
    });
  const unlock = (token, number) =>
    getStore().unlock({ keys: [`${seat}:${number}`], token });

  beforeEach(() => {
    seat = crypto.randomUUID();
  });

  it('gives a lock to only one of 10 users at the same moment', async () => {
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, index) => lock(`user-${index}`, 1)),
    );

    expect(answers.filter(Boolean)).toHaveLength(1);
  });

  it('locks all seats or none', async () => {
    await lock('rahim', 2);

    expect(await lock('karim', 1, 2)).toBe(false);
    expect(await lock('rahim', 1)).toBe(true);
  });

  it('opens only its own locks', async () => {
    await lock('rahim', 1);

    await unlock('karim', 1);
    expect(await lock('karim', 1)).toBe(false);

    await unlock('rahim', 1);
    expect(await lock('karim', 1)).toBe(true);
  });
}

describe('lock store in memory', () => {
  const store = createMemoryLockStore();

  describeStore(() => store);
});

const describeRedis = redisUrl ? describe : describe.skip;

describeRedis('lock store in Redis (R30)', () => {
  // A new prefix for each run: it never touches the keys of the app.
  const prefix = `etrain:test:${crypto.randomUUID()}:`;
  let client;
  let store;

  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    client = connectRedis(redisUrl);
    await once(client, 'ready');
    store = createRedisLockStore(client, prefix);
  });

  // The keys need no cleaning: each one ends after 5 seconds.
  afterAll(async () => {
    await client.close();
    jest.restoreAllMocks();
  });

  describeStore(() => store);

  it('ends a lock by itself, also when the server has crashed', async () => {
    await store.lock({ keys: ['crash'], token: 'a', ms: 5_000 });

    const timeLeft = await client.pTTL(`${prefix}crash`);
    expect(timeLeft).toBeGreaterThan(0);
    expect(timeLeft).toBeLessThanOrEqual(5_000);
  });
});
