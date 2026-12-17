const crypto = require('node:crypto');
const { once } = require('node:events');

const { connectRedis } = require('../../src/lib/redis');
const { createRedisCacheStore } = require('../../src/lib/redisCacheStore');

// CI sets this to its own Redis. "npm run test:redis" sets it to yours.
// windowStore.test.js already stops CI when it is missing.
const redisUrl = process.env.REDIS_URL_TEST;
const describeRedis = redisUrl ? describe : describe.skip;

describeRedis('cache in Redis (R14.1)', () => {
  // A new prefix for each run: it never touches the keys of the app.
  const prefix = `etrain:test:${crypto.randomUUID()}:`;
  let client;
  let store;

  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    client = connectRedis(redisUrl);
    await once(client, 'ready');
    store = createRedisCacheStore(client, prefix);
  });

  afterAll(async () => {
    await client.del(`${prefix}train:701`);
    await client.close();
    jest.restoreAllMocks();
  });

  it('gives back the same text, and null for an unknown key', async () => {
    await store.set('train:701', '"সুবর্ণ এক্সপ্রেস"', 60);

    expect(await store.get('train:701')).toBe('"সুবর্ণ এক্সপ্রেস"');
    expect(await store.get('train:702')).toBeNull();
  });

  it('lets Redis delete the text after the time', async () => {
    await store.set('train:701', 'text', 60);

    const secondsLeft = await client.ttl(`${prefix}train:701`);
    expect(secondsLeft).toBeGreaterThan(0);
    expect(secondsLeft).toBeLessThanOrEqual(60);
  });
});
