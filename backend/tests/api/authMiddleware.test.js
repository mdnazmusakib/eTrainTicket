const express = require('express');
const request = require('supertest');

const { createMemoryWindowStore } = require('../../src/lib/memoryWindowStore');
const { createRateLimiter } = require('../../src/lib/rateLimiter');
const { createAuth } = require('../../src/middleware/auth');
const { errorHandler } = require('../../src/middleware/errorHandler');
const { requireRole } = require('../../src/middleware/requireRole');
const { createAuthService } = require('../../src/services/auth.service');
const { createTestClient } = require('../helpers/testDatabase');
const { PEOPLE, bearer, insertUser } = require('../helpers/testUsers');

const JWT_SECRET = 'test-only-secret-that-protects-nothing-real';

// The app has no staff page yet, so this small app has one. It uses the real
// checks with the real test database.
describe('a staff route (R1.7)', () => {
  let prisma;
  let app;
  let user;

  const openStaffPage = (token) => {
    const call = request(app).get('/staff');
    return token ? call.set('Authorization', token) : call;
  };
  const setRole = (role) =>
    prisma.user.update({ where: { id: user.id }, data: { role } });

  beforeAll(() => {
    prisma = createTestClient();
    const authService = createAuthService({
      prisma,
      jwtSecret: JWT_SECRET,
      now: () => new Date(),
    });

    app = express();
    app.get(
      '/staff',
      createAuth(
        authService,
        createRateLimiter({
          store: createMemoryWindowStore(),
          fallbackStore: createMemoryWindowStore(),
          now: () => new Date(),
        }),
      ),
      requireRole('COUNTER_STAFF', 'TTE'),
      (req, res) => res.json({ opened: true }),
    );
    app.get('/broken', () => {
      throw new Error('secret detail about the server');
    });
    app.use(errorHandler);
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    user = await insertUser(prisma, PEOPLE.RAHIM);
  });

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('answers 401 without a token', async () => {
    const response = await openStaffPage();

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('NOT_LOGGED_IN');
  });

  it.each([
    ['USER', 403],
    ['ORGANIZER', 403],
    ['ADMIN', 403],
    ['COUNTER_STAFF', 200],
    ['TTE', 200],
  ])('answers the role %s with %i', async (role, status) => {
    await setRole(role);
    const token = bearer(user.id, new Date());

    expect((await openStaffPage(token)).status).toBe(status);
  });

  it('follows a role change at once, with the same token', async () => {
    const token = bearer(user.id, new Date());

    await setRole('TTE');
    expect((await openStaffPage(token)).status).toBe(200);

    await setRole('USER');
    expect((await openStaffPage(token)).status).toBe(403);
  });

  it('hides the details of an unexpected error', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await request(app).get('/broken');

    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('secret detail');
    // We still see it in the server log.
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});
