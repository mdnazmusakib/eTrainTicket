const { createHash } = require('node:crypto');

const request = require('supertest');

const { createTestApp } = require('../helpers/testApp');
const { createTestClient } = require('../helpers/testDatabase');

jest.setTimeout(60_000);

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const RAHIM = {
  name: 'Rahim Uddin',
  email: 'rahim@example.com',
  phone: '01712345678',
  nid: '1234567890',
  password: 'river-boat-42',
};

describe('email verification (R1.3)', () => {
  let prisma;
  let app;
  let mails;
  let mailer;
  let currentTime;
  let accessToken;
  let registered;

  const wait = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  const post = (path, body) =>
    request(app)
      .post(`/api/auth${path}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send(body);
  const verify = (code) => post('/verify-email', { code });
  const resend = () => post('/verify-email/resend');
  const codeIn = (mail) => mail.text.match(/\b\d{6}\b/)[0];
  const lastCode = () => codeIn(mails.at(-1));
  /** A code that is certainly wrong: "123456" becomes "123457". */
  const wrongCode = () =>
    String((Number(lastCode()) + 1) % 1_000_000).padStart(6, '0');
  const isVerified = async () => (await prisma.user.findFirst()).isVerified;
  const login = async () => {
    const { phone, password } = RAHIM;
    accessToken = (await post('/login', { phone, password })).body.accessToken;
  };

  beforeAll(() => {
    prisma = createTestClient();
  });

  beforeEach(async () => {
    currentTime = new Date('2026-12-14T06:00:00Z');
    ({ app, mails, mailer } = createTestApp({
      prisma,
      now: () => currentTime,
    }));
    await prisma.user.deleteMany();
    registered = await post('/register', RAHIM);
    await login();
  });

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('sends a 6-digit code to the new user', () => {
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(RAHIM.email);
    expect(mails[0].text).toMatch(/\b\d{6}\b/);
  });

  it('also gives the code to the website, for the pop-up (Sakib, 2026-12-16)', async () => {
    expect(registered.body.emailCode).toBe(lastCode());

    const { status, body } = await resend();

    expect(status).toBe(200);
    expect(body).toEqual({ emailCode: lastCode() });
    expect((await verify(body.emailCode)).status).toBe(200);
  });

  it('verifies the account with the right code', async () => {
    const response = await verify(lastCode());

    expect(response.status).toBe(200);
    expect(response.body.user.isVerified).toBe(true);
    expect(await isVerified()).toBe(true);
  });

  it('refuses a wrong code', async () => {
    const response = await verify(wrongCode());

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('WRONG_CODE');
    expect(await isVerified()).toBe(false);
  });

  it('accepts the code for 10 minutes, and not longer', async () => {
    const code = lastCode();

    wait(10 * MINUTE);
    expect((await verify(code)).status).toBe(400);

    wait(-SECOND);
    expect((await verify(code)).status).toBe(200);
  });

  it('accepts the right code after 4 wrong tries', async () => {
    for (let i = 0; i < 4; i += 1) {
      await verify(wrongCode());
    }

    expect((await verify(lastCode())).status).toBe(200);
  });

  it('refuses even the right code after 5 wrong tries', async () => {
    for (let i = 0; i < 5; i += 1) {
      await verify(wrongCode());
    }

    expect((await verify(lastCode())).status).toBe(400);
    expect(await isVerified()).toBe(false);
  });

  it('checks at most 5 guesses, even when 20 arrive together', async () => {
    const right = lastCode();
    const guesses = Array(20).fill(wrongCode());
    // Open the connections first, so that the requests really run together.
    await Promise.all(
      Array.from(
        { length: 10 },
        () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.1)`,
      ),
    );

    await Promise.all(guesses.map(verify));

    expect((await prisma.otpCode.findFirst()).attempts).toBe(5);
    expect((await verify(right)).status).toBe(400);
  });

  it('sends a new code, and the old one stops working', async () => {
    const oldCode = lastCode();

    expect((await resend()).status).toBe(200);

    // One time in a million both codes are equal. Then there is nothing to check.
    if (lastCode() !== oldCode) {
      expect((await verify(oldCode)).status).toBe(400);
    }
    expect((await verify(lastCode())).status).toBe(200);
  });

  it('answers 409 when the account is already verified', async () => {
    const code = lastCode();
    await verify(code);

    expect((await verify(code)).status).toBe(409);
    expect((await resend()).status).toBe(409);
    expect(mails).toHaveLength(1);
  });

  it('does not store the code in a form that can be solved', async () => {
    const { codeHash } = await prisma.otpCode.findFirst();

    const simpleHash = createHash('sha256').update(lastCode()).digest('hex');
    expect(codeHash).not.toBe(simpleHash);
    expect(codeHash).not.toContain(lastCode());
  });

  it.each([undefined, '12345', '1234567', 'abcdef', 123456])(
    'refuses the code %j with 400 and names the field',
    async (code) => {
      const response = await verify(code);

      expect(response.status).toBe(400);
      expect(response.body.error.details).toHaveProperty('code');
    },
  );

  it.each(['/verify-email', '/verify-email/resend'])(
    'answers 401 on %s without a login',
    async (path) => {
      accessToken = 'not-a-token';

      expect((await post(path, { code: '123456' })).status).toBe(401);
    },
  );

  it('sends at most 3 codes in 10 minutes, the first one included', async () => {
    expect((await resend()).status).toBe(200);
    expect((await resend()).status).toBe(200);

    const fourth = await resend();

    expect(fourth.status).toBe(429);
    expect(fourth.headers['retry-after']).toBe('600');
    expect(mails).toHaveLength(3);

    wait(10 * MINUTE);
    expect((await resend()).status).toBe(200);
  });

  describe('when the mail server is broken', () => {
    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      mailer.send = async () => {
        throw new Error('mail server is down');
      };
    });

    afterEach(() => jest.restoreAllMocks());

    it('still creates the account', async () => {
      const response = await post('/register', {
        ...RAHIM,
        email: 'karim@example.com',
        phone: '01812345678',
        nid: '1234567890123',
      });

      expect(response.status).toBe(201);
      expect(response.body.emailCode).toBeNull();
    });

    it('tells the user who asks for a new code', async () => {
      const response = await resend();

      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe('EMAIL_NOT_SENT');
    });
  });
});
