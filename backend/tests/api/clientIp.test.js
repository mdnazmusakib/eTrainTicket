const request = require('supertest');

const { createApp } = require('../../src/app');
const { RATE_LIMITS } = require('../../src/config/business');
const { createTestApp } = require('../helpers/testApp');
const { createTestClient } = require('../helpers/testDatabase');

const SECRET = 'a-test-secret-that-protects-nothing';
const { limit } = RATE_LIMITS.REGISTER;

/** Like online: Vercel and Render stand between the visitor and the server. */
describe('the address of the visitor (R15.2)', () => {
  let prisma;
  let app;

  /** @param {string} forwarded the header X-Forwarded-For */
  const send = (forwarded, secret) => {
    // An empty form: 400 when the limit lets it pass, without a new account.
    const call = request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', forwarded)
      .send({});
    return secret === undefined ? call : call.set('X-Origin-Secret', secret);
  };
  const useUpLimit = async (forwarded, secret) => {
    for (let i = 0; i < limit; i += 1) {
      expect((await send(forwarded, secret)).status).toBe(400);
    }
  };

  beforeAll(() => {
    prisma = createTestClient();
  });

  beforeEach(() => {
    const { services } = createTestApp({ prisma, now: () => new Date() });
    app = createApp(services, { originSecret: SECRET });
  });

  afterAll(() => prisma.$disconnect());

  it('gives each visitor of the website an own limit', async () => {
    await useUpLimit('203.0.113.1, 10.0.0.9', SECRET);

    // The second address is a server on the way. It is the same for everybody.
    expect((await send('203.0.113.1, 10.0.0.8', SECRET)).status).toBe(429);
    expect((await send('203.0.113.2, 10.0.0.9', SECRET)).status).toBe(400);
  });

  it.each([
    ['without the secret', undefined],
    ['with a wrong secret', 'wrong'],
    ['with an empty secret', ''],
  ])('does not believe an invented address %s', async (_name, secret) => {
    for (let i = 0; i < limit; i += 1) {
      await send(`203.0.113.${i}`, secret);
    }

    expect((await send('198.51.100.7', secret)).status).toBe(429);
    // And the real visitors do not suffer.
    expect((await send('198.51.100.7', SECRET)).status).toBe(400);
  });

  it('never believes the header when there is no secret, like on a PC', async () => {
    const { services } = createTestApp({ prisma, now: () => new Date() });
    app = createApp(services);

    await useUpLimit('203.0.113.1', '');

    expect((await send('203.0.113.2', '')).status).toBe(429);
  });

  it('uses the connection when the header has no address', async () => {
    await useUpLimit('not-an-address', SECRET);

    expect((await send('something-else', SECRET)).status).toBe(429);
  });
});
