const { setTimeout: sleep } = require('node:timers/promises');

const jwt = require('jsonwebtoken');
const request = require('supertest');

const { createTestApp } = require('../helpers/testApp');
const { createTestClient } = require('../helpers/testDatabase');

// Every hash and every check takes about half a second on purpose (bcrypt).
jest.setTimeout(60_000);

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const RAHIM = {
  name: 'Rahim Uddin',
  email: 'rahim@example.com',
  phone: '01712345678',
  nid: '1234567890',
  password: 'river-boat-42',
};
const KARIM = {
  name: 'Karim Mia',
  email: 'karim@example.com',
  phone: '01812345678',
  nid: '1234567890123',
  password: 'mango-tree-17',
};

describe('/api/auth', () => {
  let prisma;
  let app;
  let currentTime;

  const post = (path, body) => request(app).post(`/api/auth${path}`).send(body);
  const register = (body) => post('/register', body);
  const login = ({ phone, password }) => post('/login', { phone, password });
  const me = (accessToken) =>
    request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
  const refresh = (token) =>
    post('/refresh').set('Cookie', `refreshToken=${token}`);

  /** The full cookie line the server sent, for example "refreshToken=abc; Path=..." */
  const cookieLine = (response) => response.headers['set-cookie'][0];
  const refreshTokenOf = (response) =>
    cookieLine(response).match(/^refreshToken=([^;]*)/)[1];

  /** Supertest sends a request only when someone waits for it. This sends it now. */
  const send = (pending) => pending.then((response) => response);

  /** Waits until a request is waiting for a locked row. */
  async function waitUntilBlocked(tx) {
    const countBlocked = async () => {
      const [{ count }] = await tx.$queryRaw`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;

      return count;
    };
    while ((await countBlocked()) === 0) {
      await sleep(20);
    }
  }

  beforeAll(() => {
    prisma = createTestClient();
  });

  beforeEach(async () => {
    currentTime = new Date('2026-12-14T06:00:00Z');
    // A new app for each test, so the rate limits start at zero.
    ({ app } = createTestApp({ prisma, now: () => currentTime }));
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('POST /register (R1.1, R1.2)', () => {
    it('creates an unverified account with the role USER', async () => {
      const response = await register(RAHIM);

      expect(response.status).toBe(201);
      // toEqual also proves that no password, hash or NID is sent back.
      expect(response.body).toEqual({
        user: {
          id: expect.any(Number),
          name: 'Rahim Uddin',
          email: 'rahim@example.com',
          phone: '01712345678',
          role: 'USER',
          isVerified: false,
        },
        // For the pop-up, because the app sends no real email (Sakib, 2026-12-16).
        emailCode: expect.stringMatching(/^\d{6}$/),
      });
    });

    it('stores a bcrypt hash, not the password (R1.4)', async () => {
      await register(RAHIM);

      const { passwordHash } = await prisma.user.findFirst();
      expect(passwordHash).toMatch(/^\$2b\$12\$/);
    });

    it.each([
      ['name', ''],
      ['name', '   '],
      ['email', 'rahim.example.com'],
      ['phone', '01212345678'],
      ['phone', '+8801712345678'],
      ['phone', '0171234567'],
      ['nid', '12345678901'],
      ['nid', '12345abcde'],
      ['password', 'short-7'],
      ['password', 'x'.repeat(73)],
      // 25 letters of 3 bytes each: short to read, but 75 bytes.
      ['password', 'ক'.repeat(25)],
      ['password', 12345678],
    ])('refuses %s = %j with 400 and names the field', async (field, value) => {
      const response = await register({ ...RAHIM, [field]: value });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_INPUT');
      expect(Object.keys(response.body.error.details)).toEqual([field]);
      expect(await prisma.user.count()).toBe(0);
    });

    it('accepts a password of exactly 72 bytes', async () => {
      const response = await register({ ...RAHIM, password: 'x'.repeat(72) });

      expect(response.status).toBe(201);
    });

    it('names every missing field when the body is empty', async () => {
      const response = await register({});

      expect(response.status).toBe(400);
      expect(Object.keys(response.body.error.details).sort()).toEqual([
        'email',
        'name',
        'nid',
        'password',
        'phone',
      ]);
    });

    it('refuses someone who tries to register as ADMIN', async () => {
      const response = await register({ ...RAHIM, role: 'ADMIN' });

      expect(response.status).toBe(400);
      expect(response.body.error.details).toHaveProperty('role');
      expect(await prisma.user.count()).toBe(0);
    });

    it('answers broken JSON with 400 in the same shape', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .set('Content-Type', 'application/json')
        .send('{"name": ');

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_JSON');
    });

    it.each([
      ['email', RAHIM.email],
      ['email', 'RAHIM@Example.com'],
      ['phone', RAHIM.phone],
      ['nid', RAHIM.nid],
    ])('refuses a used %s (%s) with 409', async (field, value) => {
      await register(RAHIM);

      const response = await register({ ...KARIM, [field]: value });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('ALREADY_REGISTERED');
      expect(response.body.error.details).toEqual({
        [field]: 'is already registered',
      });
      expect(await prisma.user.count()).toBe(1);
    });

    it('lets one win when two register with one NID together', async () => {
      const responses = await Promise.all([
        register(RAHIM),
        register({ ...KARIM, nid: RAHIM.nid }),
      ]);

      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await prisma.user.count()).toBe(1);
    });
  });

  describe('POST /login (R1.4)', () => {
    beforeEach(() => register(RAHIM));

    it('returns an access token and the user', async () => {
      const response = await login(RAHIM);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        accessToken: expect.any(String),
        user: expect.objectContaining({ phone: RAHIM.phone, role: 'USER' }),
      });
      expect(JSON.stringify(response.body)).not.toMatch(/\$2b\$|nid|password/i);
    });

    it('sends the refresh token only in a protected cookie', async () => {
      const response = await login(RAHIM);

      const cookie = cookieLine(response);
      expect(cookie).toMatch(/; HttpOnly/);
      expect(cookie).toMatch(/; Secure/);
      expect(cookie).toMatch(/; SameSite=Lax/);
      expect(cookie).toMatch(/; Path=\/api\/auth/);
      expect(cookie).toMatch(/Max-Age=604800/);
      expect(JSON.stringify(response.body)).not.toContain(
        refreshTokenOf(response),
      );
    });

    it('stores only a hash of the refresh token', async () => {
      const response = await login(RAHIM);

      const saved = await prisma.refreshToken.findFirst();
      expect(saved.tokenHash).not.toBe(refreshTokenOf(response));
    });

    it('gives the same answer for a wrong password and an unknown phone', async () => {
      const wrongPassword = await login({ ...RAHIM, password: 'wrong-pass' });
      const unknownPhone = await login({ ...RAHIM, phone: KARIM.phone });

      expect(wrongPassword.status).toBe(401);
      expect(unknownPhone.status).toBe(401);
      expect(unknownPhone.body).toEqual(wrongPassword.body);
    });

    it.each([
      ['phone', undefined],
      ['phone', "' OR 1=1 --"],
      ['phone', { not: '' }],
      ['password', undefined],
      ['password', 'x'.repeat(73)],
    ])('refuses %s = %j with 400', async (field, value) => {
      const response = await login({ ...RAHIM, [field]: value });

      expect(response.status).toBe(400);
      expect(Object.keys(response.body.error.details)).toEqual([field]);
    });
  });

  describe('GET /me (R1.7)', () => {
    let accessToken;

    beforeEach(async () => {
      await register(RAHIM);
      accessToken = (await login(RAHIM)).body.accessToken;
    });

    it('returns the logged-in user', async () => {
      const response = await me(accessToken);

      expect(response.status).toBe(200);
      expect(response.body.user.phone).toBe(RAHIM.phone);
    });

    it('works for 15 minutes and then answers 401', async () => {
      const loginTime = currentTime.getTime();

      currentTime = new Date(loginTime + 15 * MINUTE - 1000);
      expect((await me(accessToken)).status).toBe(200);

      currentTime = new Date(loginTime + 15 * MINUTE);
      expect((await me(accessToken)).status).toBe(401);
    });

    it('answers 401 without a token', async () => {
      const response = await request(app).get('/api/auth/me');

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('NOT_LOGGED_IN');
    });

    it.each([
      [
        'signed with another secret',
        { secret: 'another-secret', algorithm: 'HS256' },
      ],
      ['without a signature', { secret: '', algorithm: 'none' }],
    ])('answers 401 for a token %s', async (_name, { secret, algorithm }) => {
      const { id } = await prisma.user.findFirst();
      const forged = jwt.sign(
        { sub: String(id), iat: currentTime.getTime() / 1000 },
        secret,
        { algorithm, expiresIn: '15m' },
      );

      expect((await me(forged)).status).toBe(401);
    });

    it('answers 401 when the account no longer exists', async () => {
      await prisma.user.deleteMany();

      expect((await me(accessToken)).status).toBe(401);
    });
  });

  describe('POST /refresh (BR-04)', () => {
    let firstToken;

    beforeEach(async () => {
      await register(RAHIM);
      firstToken = refreshTokenOf(await login(RAHIM));
    });

    it('gives a new access token and a new refresh token', async () => {
      const response = await refresh(firstToken);

      expect(response.status).toBe(200);
      expect((await me(response.body.accessToken)).status).toBe(200);
      expect(refreshTokenOf(response)).not.toBe(firstToken);
    });

    it('stays logged in while the app is used within 7 days', async () => {
      const loginTime = currentTime.getTime();

      currentTime = new Date(loginTime + 6 * DAY);
      const second = await refresh(firstToken);
      currentTime = new Date(loginTime + 12 * DAY);
      const third = await refresh(refreshTokenOf(second));

      expect(third.status).toBe(200);
    });

    it('answers 401 after 7 days without using the app', async () => {
      currentTime = new Date(currentTime.getTime() + 7 * DAY);

      expect((await refresh(firstToken)).status).toBe(401);
    });

    it('ends all logins when an old refresh token is used again', async () => {
      const otherDevice = refreshTokenOf(await login(RAHIM));
      const newToken = refreshTokenOf(await refresh(firstToken));

      currentTime = new Date(currentTime.getTime() + 10_001);
      const stolenUse = await refresh(firstToken);

      expect(stolenUse.status).toBe(401);
      expect((await refresh(newToken)).status).toBe(401);
      expect((await refresh(otherDevice)).status).toBe(401);
    });

    it('accepts 5 requests together, like 5 open tabs', async () => {
      // Open 5 connections first. Otherwise the first request is finished
      // before the others are connected, and nothing happens together.
      await Promise.all(
        Array.from(
          { length: 5 },
          () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.1)`,
        ),
      );

      const responses = await Promise.all(
        Array.from({ length: 5 }, () => refresh(firstToken)),
      );

      expect(responses.map(({ status }) => status)).toEqual(Array(5).fill(200));
      // Every tab has its own working login.
      for (const response of responses) {
        expect((await refresh(refreshTokenOf(response))).status).toBe(200);
      }
    });

    it('accepts the replaced token for 10 more seconds', async () => {
      await refresh(firstToken);
      currentTime = new Date(currentTime.getTime() + 10_000);

      expect((await refresh(firstToken)).status).toBe(200);
    });

    it('does not bring a login back after the logout', async () => {
      const otherDevice = refreshTokenOf(await login(RAHIM));
      await post('/logout').set('Cookie', `refreshToken=${firstToken}`);

      expect((await refresh(firstToken)).status).toBe(401);
      // A late request of an old tab is not a thief.
      expect((await refresh(otherDevice)).status).toBe(200);
    });

    it.each([
      ['no cookie', () => post('/refresh')],
      ['an unknown token', () => refresh('f'.repeat(64))],
    ])('answers 401 for %s', async (_name, send) => {
      expect((await send()).status).toBe(401);
    });
  });

  describe('POST /logout', () => {
    it('ends this login only, and removes the cookie', async () => {
      await register(RAHIM);
      const phoneToken = refreshTokenOf(await login(RAHIM));
      const laptopToken = refreshTokenOf(await login(RAHIM));

      const response = await post('/logout').set(
        'Cookie',
        `refreshToken=${phoneToken}`,
      );

      expect(response.status).toBe(204);
      expect(cookieLine(response)).toMatch(/^refreshToken=;.*Path=\/api\/auth/);
      expect((await refresh(laptopToken)).status).toBe(200);
      expect((await refresh(phoneToken)).status).toBe(401);
    });

    it('stops the access token of this login at once, and no other one', async () => {
      await register(RAHIM);
      const phone = await login(RAHIM);
      const laptop = await login(RAHIM);
      // Two tabs on the phone. Each one refreshed, so each has its own tokens.
      const firstTab = await refresh(refreshTokenOf(phone));
      const secondTab = await refresh(refreshTokenOf(phone));

      await post('/logout').set(
        'Cookie',
        `refreshToken=${refreshTokenOf(secondTab)}`,
      );

      for (const tab of [phone, firstTab, secondTab]) {
        expect((await me(tab.body.accessToken)).status).toBe(401);
        expect((await refresh(refreshTokenOf(tab))).status).toBe(401);
      }
      expect((await me(laptop.body.accessToken)).status).toBe(200);
      expect((await refresh(refreshTokenOf(laptop))).status).toBe(200);
    });

    it('wins against refreshes of other tabs at the same moment', async () => {
      await register(RAHIM);
      const laptop = await login(RAHIM);

      for (let round = 0; round < 10; round += 1) {
        const phone = await login(RAHIM);
        currentTime = new Date(currentTime.getTime() + 60_000);
        const token = refreshTokenOf(phone);

        const [, , ...answers] = await Promise.all([
          post('/logout').set('Cookie', `refreshToken=${token}`),
          null,
          refresh(token),
          refresh(token),
          refresh(token),
        ]);

        for (const { status, body } of answers) {
          if (status === 200) {
            expect((await me(body.accessToken)).status).toBe(401);
          }
        }
      }
      // It was no false alarm: the other device is still logged in.
      expect((await refresh(refreshTokenOf(laptop))).status).toBe(200);
    });

    it.each([
      ['for the first time', false],
      ['again, seconds after another tab', true],
    ])('waits for a tab that uses the token %s', async (_, isUsed) => {
      await register(RAHIM);
      const token = refreshTokenOf(await login(RAHIM));
      if (isUsed) {
        await refresh(token);
      }
      let refreshing;
      let loggingOut;

      // While the user row is locked, no new token of this user can be saved. So
      // the refresh stops in the middle, and the logout arrives exactly then.
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" FOR UPDATE`;
        refreshing = send(refresh(token));
        await waitUntilBlocked(tx);
        loggingOut = send(
          post('/logout').set('Cookie', `refreshToken=${token}`),
        );
        await sleep(500);
      });

      const { status, body } = await refreshing;
      expect(status).toBe(200);
      expect((await loggingOut).status).toBe(204);
      expect((await me(body.accessToken)).status).toBe(401);
    });

    it('answers 204 even when nobody is logged in', async () => {
      expect((await post('/logout')).status).toBe(204);
    });
  });
});
