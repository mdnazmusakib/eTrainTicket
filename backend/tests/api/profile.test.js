const request = require('supertest');

const { hashPassword, isCorrectPassword } = require('../../src/lib/password');
const { createTestApp } = require('../helpers/testApp');
const { createTestClient } = require('../helpers/testDatabase');
const { PEOPLE, insertUser, newBearer } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
const PASSWORD = 'river-boat-42';
const NEW_PASSWORD = 'green-field-77';

describe('profile API', () => {
  let prisma;
  let app;
  let mails;
  let mailer;
  let passwordHash;
  let currentTime;
  let rahim;

  const wait = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  /** A request with a valid login, also after a password change. */
  const call = async (method, path, body, caller = rahim) => {
    const token = await newBearer(prisma, caller.id, currentTime);

    // prettier-ignore
    return request(app)[method](`/api${path}`)
      .set('Authorization', token)
      .send(body);
  };
  const saved = () => prisma.user.findUnique({ where: { id: rahim.id } });
  const codeIn = ({ text }) => text.match(/\b\d{6}\b/)[0];
  const mailsTo = (address) => mails.filter(({ to }) => to === address);
  const lastSms = () => prisma.smsLog.findFirst({ orderBy: { id: 'desc' } });
  const login = (password) =>
    request(app).post('/api/auth/login').send({ phone: rahim.phone, password });
  const refresh = (cookie) =>
    request(app).post('/api/auth/refresh').set('Cookie', cookie);
  const cookieOf = (response) => response.headers['set-cookie'][0];

  const requestEmail = (email, currentPassword = PASSWORD) =>
    call('post', '/profile/email', { email, currentPassword });
  const confirmEmail = (code) =>
    call('post', '/profile/email/confirm', { code });
  const requestPhone = (phone, currentPassword = PASSWORD) =>
    call('post', '/profile/phone', { phone, currentPassword });
  const confirmPhone = (code) =>
    call('post', '/profile/phone/confirm', { code });
  const changePassword = (currentPassword = PASSWORD) =>
    call('put', '/profile/password', {
      currentPassword,
      newPassword: NEW_PASSWORD,
    });

  beforeAll(async () => {
    prisma = createTestClient();
    passwordHash = await hashPassword(PASSWORD);
  });

  beforeEach(async () => {
    currentTime = new Date('2026-12-14T06:00:00Z');
    ({ app, mails, mailer } = createTestApp({
      prisma,
      now: () => currentTime,
    }));
    await prisma.user.deleteMany();
    rahim = await insertUser(prisma, { ...PEOPLE.RAHIM, passwordHash });
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it.each([
    ['patch', '/profile'],
    ['post', '/profile/email'],
    ['post', '/profile/email/confirm'],
    ['post', '/profile/phone'],
    ['post', '/profile/phone/confirm'],
    ['put', '/profile/password'],
    ['get', '/sms'],
    ['get', '/emails'],
    ['get', '/emails/waiting'],
  ])('answers 401 on %s %s without a login', async (method, path) => {
    expect((await request(app)[method](`/api${path}`)).status).toBe(401);
  });

  describe('name (R21.1)', () => {
    it('changes the name', async () => {
      const response = await call('patch', '/profile', {
        name: ' Rahim Khan ',
      });

      expect(response.status).toBe(200);
      expect(response.body.user.name).toBe('Rahim Khan');
      expect((await saved()).name).toBe('Rahim Khan');
    });

    it.each(['email', 'phone', 'nid', 'role', 'isVerified'])(
      'refuses to change "%s" here',
      async (field) => {
        const response = await call('patch', '/profile', {
          name: 'Rahim Khan',
          [field]: PEOPLE.KARIM[field] ?? 'ADMIN',
        });

        expect(response.status).toBe(400);
        expect(response.body.error.details).toHaveProperty(field);
        expect((await saved()).name).toBe(rahim.name);
      },
    );
  });

  describe('email (R21.1)', () => {
    const NEW_EMAIL = 'new@example.com';

    it('changes only after the code from the new address', async () => {
      expect((await requestEmail('New@Example.com')).status).toBe(204);
      expect((await saved()).email).toBe(rahim.email);

      const response = await confirmEmail(codeIn(mailsTo(NEW_EMAIL)[0]));

      expect(response.status).toBe(200);
      expect(response.body.user.email).toBe(NEW_EMAIL);
      expect((await saved()).email).toBe(NEW_EMAIL);
    });

    it('tells the old address, without the new one', async () => {
      await requestEmail(NEW_EMAIL);
      expect(mailsTo(rahim.email)).toHaveLength(0);

      await confirmEmail(codeIn(mailsTo(NEW_EMAIL)[0]));

      const [notice] = mailsTo(rahim.email);
      expect(notice.subject).toBe('Your email address was changed');
      expect(notice.text).not.toContain(NEW_EMAIL);
    });

    it('refuses a wrong code, a late code and a used code', async () => {
      await requestEmail(NEW_EMAIL);
      const code = codeIn(mails.at(-1));
      const wrongCode = String((Number(code) + 1) % 1_000_000);

      const wrong = await confirmEmail(wrongCode.padStart(6, '0'));
      wait(10 * MINUTE);
      const late = await confirmEmail(code);
      wait(-MINUTE);
      const right = await confirmEmail(code);
      const again = await confirmEmail(code);

      expect([wrong, late, right, again].map(({ status }) => status)).toEqual([
        400, 400, 200, 400,
      ]);
    });

    it('needs the current password', async () => {
      const response = await requestEmail(NEW_EMAIL, 'wrong-password');

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('WRONG_PASSWORD');
      expect(mails).toHaveLength(0);
    });

    it('answers 409 when someone already uses the address', async () => {
      await insertUser(prisma, PEOPLE.KARIM);

      const response = await requestEmail(PEOPLE.KARIM.email);

      expect(response.status).toBe(409);
      expect(response.body.error.details).toHaveProperty('email');
      expect(mails).toHaveLength(0);
    });

    it('answers 409 when someone takes the address before the code', async () => {
      await requestEmail(PEOPLE.KARIM.email);
      await insertUser(prisma, PEOPLE.KARIM);

      const response = await confirmEmail(codeIn(mails[0]));

      expect(response.status).toBe(409);
      expect((await saved()).email).toBe(rahim.email);
    });

    it('also verifies an account with a mistyped email', async () => {
      await prisma.user.update({
        where: { id: rahim.id },
        data: { isVerified: false },
      });

      await requestEmail(NEW_EMAIL);
      await confirmEmail(codeIn(mailsTo(NEW_EMAIL)[0]));

      expect((await saved()).isVerified).toBe(true);
    });

    it('keeps the change when the notice cannot be sent', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      await requestEmail(NEW_EMAIL);
      mailer.send = async () => {
        throw new Error('mail server is down');
      };

      const response = await confirmEmail(codeIn(mails[0]));

      expect(response.status).toBe(200);
      expect((await saved()).email).toBe(NEW_EMAIL);
    });

    it('answers 503 when the code cannot be sent', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      mailer.send = async () => {
        throw new Error('mail server is down');
      };

      expect((await requestEmail(NEW_EMAIL)).status).toBe(503);
    });
  });

  describe('phone and simulated SMS (R21.1, BR-01)', () => {
    const NEW_PHONE = '01912345678';

    it('changes only after the code from the SMS', async () => {
      expect((await requestPhone(NEW_PHONE)).status).toBe(204);
      expect((await saved()).phone).toBe(rahim.phone);
      const sms = await lastSms();
      expect(sms.phone).toBe(NEW_PHONE);

      const response = await confirmPhone(codeIn(sms));

      expect(response.status).toBe(200);
      expect((await saved()).phone).toBe(NEW_PHONE);
      expect(mailsTo(rahim.email)[0].subject).toBe(
        'Your phone number was changed',
      );
    });

    it('does not verify the email', async () => {
      await prisma.user.update({
        where: { id: rahim.id },
        data: { isVerified: false },
      });

      await requestPhone(NEW_PHONE);
      await confirmPhone(codeIn(await lastSms()));

      expect(await saved()).toMatchObject({
        phone: NEW_PHONE,
        isVerified: false,
      });
    });

    it('needs the current password', async () => {
      expect((await requestPhone(NEW_PHONE, 'wrong')).status).toBe(400);
      expect(await lastSms()).toBeNull();
    });

    it('answers 409 when someone already uses the number', async () => {
      await insertUser(prisma, PEOPLE.KARIM);

      expect((await requestPhone(PEOPLE.KARIM.phone)).status).toBe(409);
    });

    it('does not accept the phone code for the email', async () => {
      await requestEmail('new@example.com');
      await requestPhone(NEW_PHONE);
      const smsCode = codeIn(await lastSms());

      // One time in a million both codes are equal. Then there is nothing to check.
      if (smsCode !== codeIn(mails[0])) {
        expect((await confirmEmail(smsCode)).status).toBe(400);
      }
      expect((await saved()).email).toBe(rahim.email);
    });

    it('shows each user only their own messages, newest first', async () => {
      const karim = await insertUser(prisma, PEOPLE.KARIM);
      await requestPhone('01911111111');
      await requestPhone('01922222222');

      const mine = await call('get', '/sms');
      const karims = await call('get', '/sms', undefined, karim);

      expect(mine.body.messages.map(({ phone }) => phone)).toEqual([
        '01922222222',
        '01911111111',
      ]);
      expect(karims.body.messages).toEqual([]);
    });

    it('shows only the messages of the last 3 days (Sakib, 2026-12-16)', async () => {
      await requestPhone('01911111111');
      const list = async () => (await call('get', '/sms')).body.messages;

      wait(3 * 24 * 60 * MINUTE - 1);
      expect(await list()).toHaveLength(1);
      wait(1);

      expect(await list()).toEqual([]);
      // Nothing is deleted.
      expect(await prisma.smsLog.count()).toBe(1);
    });
  });

  describe('limits (BR-32)', () => {
    it('counts email and SMS codes together: 3 in 10 minutes', async () => {
      await requestEmail('one@example.com');
      await requestPhone('01911111111');
      await requestEmail('two@example.com');

      expect((await requestPhone('01922222222')).status).toBe(429);

      wait(10 * MINUTE);
      expect((await requestPhone('01922222222')).status).toBe(204);
    });

    it('allows 5 password tries per minute, on all forms together', async () => {
      await changePassword('wrong-1');
      await changePassword('wrong-2');
      await requestEmail('new@example.com', 'wrong-3');
      await requestEmail('new@example.com', 'wrong-4');
      await requestPhone('01911111111', 'wrong-5');

      // Even the right password must wait now.
      expect((await changePassword()).status).toBe(429);

      wait(MINUTE);
      expect((await changePassword()).status).toBe(200);
    });
  });

  describe('password (R21.2)', () => {
    it('changes the password and stores only a hash', async () => {
      expect((await changePassword()).status).toBe(200);

      const { passwordHash: newHash } = await saved();
      expect(newHash).not.toContain(NEW_PASSWORD);
      expect(await isCorrectPassword(NEW_PASSWORD, newHash)).toBe(true);
      expect((await login(PASSWORD)).status).toBe(401);
      expect((await login(NEW_PASSWORD)).status).toBe(200);
    });

    it('needs the current password', async () => {
      expect((await changePassword('wrong-password')).status).toBe(400);
      expect((await saved()).passwordHash).toBe(passwordHash);
    });

    it.each(['short', 'x'.repeat(73), undefined])(
      'refuses the new password %s',
      async (newPassword) => {
        const response = await call('put', '/profile/password', {
          currentPassword: PASSWORD,
          newPassword,
        });

        expect(response.status).toBe(400);
        expect(response.body.error.details).toHaveProperty('newPassword');
      },
    );

    it('logs out every other device, and this one stays logged in', async () => {
      const otherDevice = cookieOf(await login(PASSWORD));

      const thisDevice = cookieOf(await changePassword());

      // The other device tries first. Its old cookie must not start the alarm
      // for stolen tokens, because that would also log out this device.
      expect((await refresh(otherDevice)).status).toBe(401);
      expect((await refresh(thisDevice)).status).toBe(200);
    });

    it('stops an email change that a thief has already started', async () => {
      await requestEmail('thief@example.com');
      const code = codeIn(mails[0]);

      await changePassword();

      expect((await confirmEmail(code)).status).toBe(400);
      expect((await saved()).email).toBe(rahim.email);
    });

    it('tells the owner, even when the notice fails', async () => {
      await changePassword();
      expect(mailsTo(rahim.email)[0].subject).toBe('Your password was changed');

      jest.spyOn(console, 'error').mockImplementation(() => {});
      mailer.send = async () => {
        throw new Error('mail server is down');
      };
      const response = await call('put', '/profile/password', {
        currentPassword: NEW_PASSWORD,
        newPassword: PASSWORD,
      });
      expect(response.status).toBe(200);
    });
  });
});
