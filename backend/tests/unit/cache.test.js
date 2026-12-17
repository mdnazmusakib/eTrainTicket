const { createCache } = require('../../src/lib/cache');
const { createMemoryCacheStore } = require('../helpers/cacheStores');

const TRAIN = { number: 701, nameBn: 'সুবর্ণ এক্সপ্রেস', offDay: null };

describe('createCache (R14)', () => {
  let warn;

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('loads once and then uses the saved value', async () => {
    const store = createMemoryCacheStore();
    const cache = createCache({ store });
    const load = jest.fn(async () => TRAIN);

    expect(await cache.getOrLoad('train:701', 60, load)).toEqual(TRAIN);
    expect(await cache.getOrLoad('train:701', 60, load)).toEqual(TRAIN);

    expect(load).toHaveBeenCalledTimes(1);
    expect(store.saved.get('train:701').seconds).toBe(60);
  });

  it('keeps different keys apart', async () => {
    const cache = createCache({ store: createMemoryCacheStore() });
    await cache.getOrLoad('train:701', 60, async () => TRAIN);

    const other = await cache.getOrLoad('train:702', 60, async () => 'other');

    expect(other).toBe('other');
  });

  it('does not save an error', async () => {
    const store = createMemoryCacheStore();
    const load = async () => {
      throw new Error('no such train');
    };

    await expect(
      createCache({ store }).getOrLoad('train:9', 60, load),
    ).rejects.toThrow('no such train');
    expect(store.saved.size).toBe(0);
  });

  it.each([
    ['is down', { get: async () => Promise.reject(new Error('down')) }],
    ['does not answer', { get: () => new Promise(() => {}) }],
    ['has a broken text', { get: async () => '{"number":' }],
    [
      'cannot save',
      {
        get: async () => null,
        set: async () => Promise.reject(new Error('full')),
      },
    ],
  ])('asks the database when the store %s (R14.3)', async (_, store) => {
    const cache = createCache({ store, timeoutMs: 20 });

    expect(await cache.getOrLoad('train:701', 60, async () => TRAIN)).toEqual(
      TRAIN,
    );
    // Saving runs in the background, so give it a moment to fail.
    await new Promise((resolve) => setImmediate(resolve));
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
