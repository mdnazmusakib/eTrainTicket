const express = require('express');
const request = require('supertest');

const { createMemoryWindowStore } = require('../../src/lib/memoryWindowStore');
const { createRateLimiter } = require('../../src/lib/rateLimiter');
const { createClientIp } = require('../../src/middleware/clientIp');
const { errorHandler } = require('../../src/middleware/errorHandler');
const { createRateLimit } = require('../../src/middleware/rateLimit');
const { requireVerified } = require('../../src/middleware/requireVerified');
const { createTestApp } = require('../helpers/testApp');
const { createTestClient } = require('../helpers/testDatabase');

const SECOND = 1000;
const MINUTE = 60 * SECOND;

describe('rate limits (R15)', () => {
  let currentTime;
  const now = () => currentTime;
  const wait = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  const statuses = async (count, send) => {
    const result = [];
    for (let i = 0; i < count; i += 1) {
      result.push((await send()).status);
    }
    return result;
  };

  beforeEach(() => {
    currentTime = new Date('2026-12-14T06:00:00Z');
  });

  describe('on the real routes', () => {
    let prisma;
    let app;

    let logins = 0;
    // Unknown phone: 401 without the slow password check. Always another one, because
    // each phone number has an own limit (attacks.test.js).
    const login = () => {
      logins += 1;
      const phone = `017${String(logins).padStart(8, '0')}`;
      return request(app)
        .post('/api/auth/login')
        .send({ phone, password: 'wrong-password' });
    };
    const register = () => request(app).post('/api/auth/register').send({});

    beforeAll(() => {
      prisma = createTestClient();
    });

    beforeEach(() => {
      ({ app } = createTestApp({ prisma, now }));
    });

    afterAll(() => prisma.$disconnect());

    it('answers login number 21 within a minute with 429', async () => {
      expect(await statuses(20, login)).toEqual(Array(20).fill(401));
      wait(20 * SECOND);

      const response = await login();

      expect(response.status).toBe(429);
      expect(response.body.error.code).toBe('TOO_MANY_REQUESTS');
      expect(response.headers['retry-after']).toBe('40');
    });

    it('never allows more than 20 logins in any 60 seconds', async () => {
      await login();
      wait(59 * SECOND);
      await statuses(19, login);

      // A simple counter starts again here and allows 20 more at once.
      wait(1 * SECOND);

      expect(await statuses(3, login)).toEqual([401, 429, 429]);
    });

    it('lets exactly 20 of 30 logins pass when they arrive together', async () => {
      const responses = await Promise.all(Array.from({ length: 30 }, login));

      const refused = responses.filter(({ status }) => status === 429);
      expect(refused).toHaveLength(10);
    });

    it('allows 120 new access tokens per minute', async () => {
      const refresh = () => request(app).post('/api/auth/refresh');
      expect(await statuses(121, refresh)).toEqual([
        ...Array(120).fill(401),
        429,
      ]);

      wait(MINUTE);
      expect((await refresh()).status).toBe(401);
    });

    it('allows 30 registrations per hour', async () => {
      expect(await statuses(31, register)).toEqual([
        ...Array(30).fill(400),
        429,
      ]);

      wait(60 * MINUTE);
      expect((await register()).status).toBe(400);
    });
  });

  describe('who is counted (R15.3)', () => {
    let app;
    const open = (ip, userId = '') =>
      request(app)
        .get('/')
        .set('X-Origin-Secret', 'test')
        .set('X-Forwarded-For', ip)
        .set('X-User', userId);

    beforeEach(() => {
      const rateLimit = createRateLimit(
        createRateLimiter({ store: createMemoryWindowStore(), now }),
      );

      app = express();
      // With the secret, a request can say which visitor it comes from.
      app.use(createClientIp('test'));
      app.use((req, res, next) => {
        const id = req.get('X-User');
        req.user = id ? { id } : undefined;
        next();
      });
      app.get(
        '/',
        rateLimit({ name: 'test', limit: 1, windowMs: MINUTE }),
        (req, res) => res.end(),
      );
      app.use(errorHandler);
    });

    it('counts each IP address alone', async () => {
      expect((await open('10.0.0.1')).status).toBe(200);
      expect((await open('10.0.0.2')).status).toBe(200);
      expect((await open('10.0.0.1')).status).toBe(429);
    });

    it('counts logged-in users alone, even with one IP address', async () => {
      expect((await open('10.0.0.1', '1')).status).toBe(200);
      expect((await open('10.0.0.1', '2')).status).toBe(200);
      expect((await open('10.0.0.1', '1')).status).toBe(429);
    });

    it('follows a user to another IP address', async () => {
      expect((await open('10.0.0.1', '1')).status).toBe(200);
      expect((await open('10.0.0.2', '1')).status).toBe(429);
    });
  });

  describe('requireVerified (BR-02)', () => {
    it.each([
      [false, 403],
      [true, 200],
    ])('verified %s -> %i', async (isVerified, status) => {
      const app = express();
      app.use((req, res, next) => {
        req.user = { id: 1, isVerified };
        next();
      });
      app.get('/', requireVerified, (req, res) => res.end());
      app.use(errorHandler);

      expect((await request(app).get('/')).status).toBe(status);
    });
  });
});
