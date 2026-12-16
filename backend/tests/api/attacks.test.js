const jwt = require('jsonwebtoken');
const request = require('supertest');

const { createApp } = require('../../src/app');
const { createServices } = require('../../src/container');
const { hashPassword } = require('../../src/lib/password');
const { NO_CACHE } = require('../helpers/cacheStores');
const { JWT_SECRET, createTestApp } = require('../helpers/testApp');
const { createTestClient } = require('../helpers/testDatabase');
const { PEOPLE, insertUser } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
const PASSWORD = 'river-boat-42';
const NEW_PASSWORD = 'green-field-77';

// Each test repeats an attack that worked in the security check of 2026-12-14.
describe('attacks that must fail', () => {
  let prisma;
  let passwordHash;
  let app;
  let mails;
  let currentTime;
  let rahim;

  const wait = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  /** A request as a logged-in user. The token is the one from a real login. */
  const call = (method, path, token, body) =>
    // prettier-ignore
    request(app)[method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const login = (password = PASSWORD, phone = rahim.phone) =>
    request(app).post('/api/auth/login').send({ phone, password });
  const tokenOf = async (response) => (await response).body.accessToken;
  const refresh = (cookie) =>
    request(app).post('/api/auth/refresh').set('Cookie', cookie);
  const cookieOf = (response) => response.headers['set-cookie'][0];
  const changePassword = (token) =>
    call('put', '/profile/password', token, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

  beforeAll(async () => {
    prisma = createTestClient();
    passwordHash = await hashPassword(PASSWORD);
  });

  beforeEach(async () => {
    currentTime = new Date('2026-12-14T06:00:00Z');
    ({ app, mails } = createTestApp({ prisma, now: () => currentTime }));
    await prisma.user.deleteMany();
    rahim = await insertUser(prisma, { ...PEOPLE.RAHIM, passwordHash });
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('1. old access tokens', () => {
    it('stop working at once after a password change', async () => {
      const thief = await tokenOf(login());
      const owner = await tokenOf(login());

      const changed = await changePassword(owner);

      expect((await call('get', '/sms', thief)).status).toBe(401);
      expect((await call('get', '/auth/me', thief)).status).toBe(401);
      expect((await call('patch', '/profile', thief, {})).status).toBe(401);
      const newToken = changed.body.accessToken;
      expect((await call('get', '/auth/me', newToken)).status).toBe(200);
    });

    it('stop working when a stolen refresh token is found', async () => {
      const first = await login();
      const second = await refresh(cookieOf(first));
      const { accessToken } = second.body;
      expect((await call('get', '/auth/me', accessToken)).status).toBe(200);

      // Within 10 seconds it could also be a second tab.
      wait(10_001);
      await refresh(cookieOf(first));

      expect((await call('get', '/auth/me', accessToken)).status).toBe(401);
    });

    it('a login that started before the password change does not survive', async () => {
      const owner = await tokenOf(login());
      const { accessToken } = (await login()).body;
      // What the database holds after such a login: the new row is saved just
      // after the password change, but it belongs to the old password.
      const late = cookieOf(await login());
      const [row] = await prisma.refreshToken.findMany({
        orderBy: { id: 'desc' },
        take: 1,
      });
      await changePassword(owner);
      await prisma.refreshToken.create({ data: row });

      expect((await refresh(late)).status).toBe(401);
      expect((await call('get', '/auth/me', accessToken)).status).toBe(401);
    });
  });

  it('1b. a token without a login number does not work', async () => {
    const token = jwt.sign(
      { sub: String(rahim.id), version: 0, iat: currentTime / 1000 },
      JWT_SECRET,
      { expiresIn: '15m' },
    );

    expect((await call('get', '/auth/me', token)).status).toBe(401);
  });

  describe('2. guessing the password of one account from many addresses', () => {
    /** Every guess comes from a new address. */
    const guess = (number, password = 'wrong-password', phone = rahim.phone) =>
      request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', `10.0.0.${number}`)
        .send({ phone, password });
    const guessTimes = async (count, phone) => {
      const statuses = [];
      for (let i = 1; i <= count; i += 1) {
        statuses.push((await guess(i, undefined, phone)).status);
      }
      return statuses;
    };

    beforeEach(() => {
      // Only for this test: lets a request choose its IP address.
      app.set('trust proxy', true);
    });

    it('stops after 10 wrong logins in 15 minutes', async () => {
      expect(await guessTimes(11)).toEqual([...Array(10).fill(401), 429]);

      // Even the right password must wait now.
      expect((await guess(12, PASSWORD)).status).toBe(429);
      wait(15 * MINUTE);
      expect((await guess(13, PASSWORD)).status).toBe(200);
    });

    it('does not show whether a phone number is registered', async () => {
      const statuses = await guessTimes(11, '01999999999');

      expect(statuses).toEqual([...Array(10).fill(401), 429]);
    });

    it('counts only wrong logins', async () => {
      await guessTimes(9);
      expect((await guess(10, PASSWORD)).status).toBe(200);

      expect((await guess(11)).status).toBe(401);
      expect((await guess(12, PASSWORD)).status).toBe(200);
    });
  });

  describe('3. breaking Redis to get rid of the limits', () => {
    it('limits logins also without Redis', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      const broken = async () => {
        throw new Error('max requests limit exceeded');
      };
      const services = createServices({
        cacheStore: NO_CACHE,
        prisma,
        jwtSecret: JWT_SECRET,
        mailer: { send: async () => {} },
        windowStore: { hit: broken, clear: broken },
        paymentGateways: {},
        websiteUrl: 'http://localhost:5173',
        now: () => currentTime,
      });
      const appWithoutRedis = createApp(services);

      const statuses = [];
      for (let i = 0; i < 6; i += 1) {
        const response = await request(appWithoutRedis)
          .post('/api/auth/login')
          .send({});
        statuses.push(response.status);
      }

      expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
    });
  });

  describe('4. misusing our emails', () => {
    const register = (data) =>
      request(app)
        .post('/api/auth/register')
        .send({ ...PEOPLE.KARIM, password: PASSWORD, ...data });

    it.each([
      'customer,\n\nYour account is locked',
      'Open http://evil.example',
      'win 1000 BDT',
      '<b>Karim</b>',
      'Karim\u0000',
      '...',
    ])('refuses the name %j', async (name) => {
      const response = await register({ name });

      expect(response.status).toBe(400);
      expect(response.body.error.details).toHaveProperty('name');
      expect(mails).toHaveLength(0);
    });

    it('answers fast for a very long name', async () => {
      const start = performance.now();

      expect((await register({ name: `${'a'.repeat(90_000)}1` })).status).toBe(
        400,
      );
      expect(performance.now() - start).toBeLessThan(1_000);
    });

    it.each([
      'Karim Ahmed',
      'Md. Abdul-Karim',
      "Sinead O'Connor",
      'José Núñez',
      'রহিম উদ্দিন',
      // With the invisible sign that some Bangla letters need.
      'র\u200d্যাব',
    ])('accepts the name %s', async (name) => {
      expect((await register({ name })).status).toBe(201);
    });

    it('never puts the name into a code email', async () => {
      await register({ name: 'Open evil.example now' });

      expect(mails[0].text).toMatch(/\b\d{6}\b/);
      expect(mails[0].text).not.toContain('evil');
    });

    it('sends at most 5 codes per hour to one address, from all accounts', async () => {
      const victim = 'victim@example.com';
      const statuses = [];

      for (let i = 0; i < 6; i += 1) {
        const { id } = await insertUser(prisma, {
          name: 'Attacker',
          email: `attacker${i}@example.com`,
          phone: `0181234567${i}`,
          nid: `999999999${i}`,
          passwordHash,
        });
        const token = await tokenOf(login(PASSWORD, `0181234567${i}`));
        const response = await call('post', '/profile/email', token, {
          email: victim,
          currentPassword: PASSWORD,
        });
        expect(id).toBeGreaterThan(0);
        statuses.push(response.status);
        // The login limit per IP address must not decide this test.
        wait(MINUTE);
      }

      expect(statuses).toEqual([204, 204, 204, 204, 204, 429]);
      expect(mails.filter(({ to }) => to === victim)).toHaveLength(5);
    });
  });

  describe('5. strange input', () => {
    it('answers 401 for a cookie with an object inside', async () => {
      const cookie = `refreshToken=${encodeURIComponent('j:{"a":1}')}`;

      expect((await refresh(cookie)).status).toBe(401);
      expect(
        (await request(app).post('/api/auth/logout').set('Cookie', cookie))
          .status,
      ).toBe(204);
    });

    it.each([
      ['patch', '/profile', { name: 'Rahim' }],
      ['get', '/sms', undefined],
      ['get', '/emails', undefined],
    ])(
      'answers 401 on %s %s for a deleted user',
      async (method, path, body) => {
        const token = await tokenOf(login());
        await prisma.user.deleteMany();

        expect((await call(method, path, token, body)).status).toBe(401);
      },
    );
  });

  describe('6. measuring the login time', () => {
    it('takes about as long for an unknown phone number', async () => {
      const timeOf = async (phone) => {
        const start = performance.now();
        await login('wrong-password', phone);
        return performance.now() - start;
      };
      await timeOf(rahim.phone);

      const known = await timeOf(rahim.phone);
      const unknown = await timeOf('01999999999');

      // It was 100 times faster. Half is enough, so a busy PC does not fail it.
      expect(unknown).toBeGreaterThan(known / 2);
    });
  });
});
