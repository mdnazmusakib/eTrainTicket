const request = require('supertest');

const { createTestApp } = require('../helpers/testApp');
const { createTestClient } = require('../helpers/testDatabase');
const { PEOPLE, bearer, insertUser } = require('../helpers/testUsers');

const NOW = new Date('2026-12-14T06:00:00Z');

describe('admin API (R1.6)', () => {
  let prisma;
  let app;
  let admin;
  let rahim;

  const call = (method, path, caller = admin) =>
    // prettier-ignore
    request(app)[method](`/api/admin${path}`)
      .set('Authorization', bearer(caller.id, NOW));
  const changeRole = (id, role, caller) =>
    call('patch', `/users/${id}/role`, caller).send({ role });
  const roleOf = async ({ id }) =>
    (await prisma.user.findUnique({ where: { id } })).role;

  beforeAll(() => {
    prisma = createTestClient();
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    ({ app } = createTestApp({ prisma, now: () => NOW }));
    admin = await insertUser(prisma, { ...PEOPLE.KARIM, role: 'ADMIN' });
    rahim = await insertUser(prisma, PEOPLE.RAHIM);
  });

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('who may use it', () => {
    const routes = [
      ['get', `/users?phone=${PEOPLE.RAHIM.phone}`],
      ['patch', '/users/1/role'],
    ];

    it.each(routes)(
      'answers 401 on %s %s without a login',
      async (...route) => {
        const [method, path] = route;

        const response = await request(app)[method](`/api/admin${path}`);

        expect(response.status).toBe(401);
      },
    );

    it.each(
      ['USER', 'ORGANIZER', 'COUNTER_STAFF', 'TTE'].flatMap((role) =>
        routes.map((route) => [role, ...route]),
      ),
    )('answers 403 for %s on %s %s', async (role, method, path) => {
      await prisma.user.update({ where: { id: rahim.id }, data: { role } });

      expect((await call(method, path, rahim)).status).toBe(403);
    });
  });

  describe('GET /users', () => {
    it('finds a user by phone, without NID and password', async () => {
      const response = await call('get', `/users?phone=${rahim.phone}`);

      expect(response.status).toBe(200);
      expect(response.body.user).toEqual({
        id: rahim.id,
        name: rahim.name,
        // Only the first letter (DB5).
        email: 'r***@example.com',
        phone: rahim.phone,
        role: 'USER',
        isVerified: true,
      });
    });

    it('answers 404 for an unknown phone', async () => {
      expect((await call('get', '/users?phone=01999999999')).status).toBe(404);
    });

    it.each(['', '?phone=017', '?phone[not]=x', '?phone=1&phone=2'])(
      'answers 400 for the search "%s"',
      async (query) => {
        expect((await call('get', `/users${query}`)).status).toBe(400);
      },
    );
  });

  describe('PATCH /users/:id/role', () => {
    it.each(['ORGANIZER', 'COUNTER_STAFF', 'TTE'])(
      'gives the role %s and takes it away again',
      async (role) => {
        const response = await changeRole(rahim.id, role);

        expect(response.status).toBe(200);
        expect(response.body.user.role).toBe(role);
        expect(await roleOf(rahim)).toBe(role);

        await changeRole(rahim.id, 'USER');
        expect(await roleOf(rahim)).toBe('USER');
      },
    );

    it.each(['ADMIN', 'KING', undefined])(
      'refuses the role %s with 400',
      async (role) => {
        const response = await changeRole(rahim.id, role);

        expect(response.status).toBe(400);
        expect(response.body.error.details).toHaveProperty('role');
        expect(await roleOf(rahim)).toBe('USER');
      },
    );

    it('never changes the role of the admin', async () => {
      const response = await changeRole(admin.id, 'USER');

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('ADMIN_ROLE_IS_FIXED');
      expect(await roleOf(admin)).toBe('ADMIN');
    });

    it('gives no staff role to an unverified user', async () => {
      await prisma.user.update({
        where: { id: rahim.id },
        data: { isVerified: false },
      });

      expect((await changeRole(rahim.id, 'TTE')).status).toBe(409);
      expect(await roleOf(rahim)).toBe('USER');
    });

    it('answers 404 for an unknown user', async () => {
      expect((await changeRole(999999999, 'TTE')).status).toBe(404);
    });

    it.each(['abc', '0', '-1', '1.5', '99999999999'])(
      'answers 400 for the user id %s',
      async (id) => {
        expect((await changeRole(id, 'TTE')).status).toBe(400);
      },
    );
  });
});
