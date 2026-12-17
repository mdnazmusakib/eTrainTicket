const { TooManyRequestsError } = require('../../src/lib/errors');
const { createMemoryWindowStore } = require('../../src/lib/memoryWindowStore');
const { createRateLimiter } = require('../../src/lib/rateLimiter');
const { connectRedis } = require('../../src/lib/redis');
const { createRedisWindowStore } = require('../../src/lib/redisWindowStore');

const RULE = { name: 'login', limit: 5, windowMs: 60_000 };
const now = () => new Date('2026-12-14T06:00:00Z');

const createLimiter = (options) =>
  createRateLimiter({
    fallbackStore: createMemoryWindowStore(),
    now,
    ...options,
  });

describe('createRateLimiter', () => {
  let warn;

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it('rounds the waiting time up to full seconds', async () => {
    const store = { hit: async () => 1_001 };
    const limiter = createLimiter({ store });

    const error = await limiter.hit(RULE, 'ip:10.0.0.1').catch((e) => e);

    expect(error).toBeInstanceOf(TooManyRequestsError);
    expect(error.retryAfterSeconds).toBe(2);
  });

  it('lets the request pass when the store is broken (BR-31)', async () => {
    const store = {
      hit: async () => {
        throw new Error('broken');
      },
    };

    const limiter = createLimiter({ store });

    for (let i = 0; i < RULE.limit; i += 1) {
      await limiter.hit(RULE, 'ip:10.0.0.1');
    }

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('broken'));
    // The limit itself still works.
    await expect(limiter.hit(RULE, 'ip:10.0.0.1')).rejects.toThrow(
      TooManyRequestsError,
    );
  });

  it('does not wait long for a store that never answers', async () => {
    const store = { hit: () => new Promise(() => {}) };
    const limiter = createLimiter({ store, timeoutMs: 20 });

    await limiter.hit(RULE, 'ip:10.0.0.1');

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('no answer in 20 ms'),
    );
  });

  it('lets the request pass when no Redis is running', async () => {
    // Nothing listens on port 1.
    const client = connectRedis('redis://127.0.0.1:1');
    const store = createRedisWindowStore(client, 'test:');

    try {
      await createLimiter({ store }).hit(RULE, 'ip:10.0.0.1');
    } finally {
      // Otherwise the client tries to connect forever, and Jest never ends.
      client.destroy();
    }

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('memory store'));
  });
});
