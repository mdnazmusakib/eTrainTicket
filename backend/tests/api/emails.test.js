const { randomUUID } = require('node:crypto');

const request = require('supertest');

const {
  EMAIL_RETRY_MINUTES,
  EMAILS_PER_PAGE,
} = require('../../src/config/business');
const {
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;

// The page /email: every email that the app has sent to this user (AD-64).
describe('emails of a user', () => {
  let prisma;
  let app;
  let services;
  let mails;
  let mailer;
  let currentTime;
  let rahim;
  let karim;
  let trip;

  const waitMs = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  const call = (method, path, user) => {
    const agent = request(app);
    return agent[method](`/api${path}`).set(
      'Authorization',
      bearer(user.id, currentTime),
    );
  };
  const list = async (user = rahim, query = '') => {
    const { status, body } = await call('get', `/emails${query}`, user);
    expect({ status, error: body.error }).toEqual({ status: 200 });
    return body;
  };
  const listWaiting = async (user = rahim) =>
    (await call('get', '/emails/waiting', user)).body.emails;
  const breakMailServer = () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(mailer, 'send').mockRejectedValue(new Error('server is down'));
  };

  /** Holds a seat and pays, like a user. The emails wait then. */
  async function buy(user = rahim) {
    const { body } = await call('post', '/bookings', user).send({
      tripId: trip.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: [{ coachId: trip.coaches[0].id, seatNumber: 1 }],
    });
    const payment = await call(
      'post',
      `/bookings/${body.booking.id}/payments`,
      user,
    )
      .set('Idempotency-Key', randomUUID())
      .send({ provider: 'TEST' });
    const tranId = payment.body.paymentUrl.split('/').at(-1);
    await request(app)
      .post(`/api/test-gateway/payments/${tranId}`)
      .send({ action: 'PAY' });

    return prisma.booking.findUnique({ where: { id: body.booking.id } });
  }

  /** Saves emails directly: 25 real ones would take long. */
  const insertEmails = (user, count) =>
    prisma.emailLog.createMany({
      data: Array.from({ length: count }, (_, index) => ({
        userId: user.id,
        toEmail: user.email,
        subject: `Email ${index + 1}`,
        text: 'Hello',
        status: 'SENT',
        createdAt: currentTime,
      })),
    });

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    await prisma.emailLog.deleteMany();
    await prisma.user.update({
      where: { id: rahim.id },
      data: { email: rahim.email, isVerified: true },
    });
    currentTime = NOON;
    ({ app, services, mails, mailer } = createTestApp({
      prisma,
      now: () => currentTime,
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('has the ticket email, exactly as it was sent', async () => {
    await buy();
    expect((await list()).emails).toEqual([]);

    await services.emailOutboxService.sendDue();

    expect(await list()).toEqual({
      emails: [
        {
          id: expect.any(Number),
          toEmail: rahim.email,
          subject: mails[0].subject,
          text: mails[0].text,
          status: 'SENT',
          createdAt: currentTime.toISOString(),
        },
      ],
      hasMore: false,
    });
  });

  it('never shows or saves a verification code (R1.3)', async () => {
    await prisma.user.update({
      where: { id: rahim.id },
      data: { isVerified: false },
    });

    const response = await call('post', '/auth/verify-email/resend', rahim);

    expect(response.status).toBe(204);
    const code = mails[0].text.match(/\b\d{6}\b/)[0];
    const [email] = (await list()).emails;
    expect(email.subject).toBe('Your verification code');
    expect(email.text).toContain('****** (only in your mailbox)');
    const saved = await prisma.emailLog.findMany();
    expect(saved).toHaveLength(1);
    expect(JSON.stringify(saved)).not.toContain(code);
    // The real email has nothing more than subject and text.
    expect(Object.keys(mails[0]).sort()).toEqual(['subject', 'text', 'to']);
  });

  it('has a code email that could not be sent, also without the code', async () => {
    await prisma.user.update({
      where: { id: rahim.id },
      data: { isVerified: false },
    });
    breakMailServer();

    const response = await call('post', '/auth/verify-email/resend', rahim);

    expect(response.status).toBe(503);
    const code = mailer.send.mock.calls[0][0].text.match(/\b\d{6}\b/)[0];
    const { emails } = await list();
    expect(emails).toMatchObject([{ status: 'FAILED' }]);
    expect(emails[0].text).not.toContain(code);
  });

  describe('when the mail server is down', () => {
    it('shows a ticket email as waiting, and as failed after the last try', async () => {
      await buy();
      breakMailServer();

      for (const minutes of [0, ...EMAIL_RETRY_MINUTES]) {
        // Not one row for each try.
        expect((await list()).emails).toEqual([]);
        expect(await listWaiting()).toHaveLength(2);
        waitMs(minutes * MINUTE);
        await services.emailOutboxService.sendDue();
      }

      expect((await list()).emails).toMatchObject([
        { status: 'FAILED', subject: expect.stringMatching(/^Your ticket/) },
      ]);
      expect(await listWaiting()).toHaveLength(1);
    });
  });

  it('never sends an email twice when it cannot be saved', async () => {
    await buy();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest
      .spyOn(prisma.emailLog, 'create')
      .mockRejectedValue(new Error('database is full'));

    await services.emailOutboxService.sendDue();
    waitMs(60 * MINUTE);
    await services.emailOutboxService.sendDue();

    expect(prisma.emailLog.create).toHaveBeenCalledTimes(1);
    expect(mails).toHaveLength(1);
  });

  describe('emails that go out later', () => {
    it('has the question after the journey, with its time', async () => {
      const booking = await buy();
      await services.emailOutboxService.sendDue();

      const waiting = await listWaiting();

      expect(waiting).toEqual([
        {
          id: expect.any(Number),
          toEmail: rahim.email,
          subject: expect.stringMatching(/^How was your journey\? .*\(703\)$/),
          sendAfter: new Date(
            booking.arrivalAt.getTime() + 60 * MINUTE,
          ).toISOString(),
        },
      ]);
      expect(await listWaiting(karim)).toEqual([]);
    });

    it('does not promise an email for a cancelled or a rated journey', async () => {
      const { id, arrivalAt } = await buy();
      await services.emailOutboxService.sendDue();
      await prisma.booking.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
      expect(await listWaiting()).toEqual([]);
      await prisma.booking.update({
        where: { id },
        data: { status: 'CONFIRMED' },
      });
      expect(await listWaiting()).toHaveLength(1);

      currentTime = arrivalAt;
      const rated = await call('post', `/bookings/${id}/feedback`, rahim).send({
        stars: 5,
      });

      expect(rated.status).toBe(201);
      expect(await listWaiting()).toEqual([]);
    });
  });

  describe('only the own emails', () => {
    it('never has an email of somebody else, also not with their id', async () => {
      await insertEmails(karim, 2);
      const [{ id }] = (await list(karim)).emails;

      expect((await list(rahim)).emails).toEqual([]);
      expect((await list(rahim, `?after=${id + 1}`)).emails).toEqual([]);
      // A user id in the address is refused, not used.
      const response = await call('get', `/emails?userId=${karim.id}`, rahim);
      expect(response.status).toBe(400);
    });

    it('may not be kept by a browser or a server in between', async () => {
      const { headers } = await call('get', '/emails', rahim);

      expect(headers['cache-control']).toBe('no-store');
    });

    it('keeps the old emails after a new email address', async () => {
      await insertEmails(rahim, 1);
      await prisma.user.update({
        where: { id: rahim.id },
        data: { email: 'rahim.new@example.com' },
      });

      expect((await list()).emails).toMatchObject([{ toEmail: rahim.email }]);
    });
  });

  it('has only the last 3 days, also for old ids', async () => {
    await insertEmails(rahim, 1);
    const [{ id }] = (await list()).emails;

    waitMs(3 * 24 * 60 * MINUTE - 1);
    expect((await list()).emails).toHaveLength(1);

    waitMs(1);
    expect(await list()).toEqual({ emails: [], hasMore: false });
    expect((await list(rahim, `?after=${id + 1}`)).emails).toEqual([]);
    // Only hidden, not deleted.
    expect(await prisma.emailLog.count()).toBe(1);
  });

  describe('many emails', () => {
    it('come in parts, the newest first, every one exactly once', async () => {
      await insertEmails(rahim, EMAILS_PER_PAGE + 5);

      const first = await list();
      // A new one in between must not move the others.
      await insertEmails(rahim, 1);
      const second = await list(rahim, `?after=${first.emails.at(-1).id}`);

      expect(first.hasMore).toBe(true);
      expect(second.hasMore).toBe(false);
      expect(
        [...first.emails, ...second.emails].map(({ subject }) => subject),
      ).toEqual(
        Array.from(
          { length: EMAILS_PER_PAGE + 5 },
          (_, index) => `Email ${EMAILS_PER_PAGE + 5 - index}`,
        ),
      );
    });

    it('has no "more" when the last part is exactly full', async () => {
      await insertEmails(rahim, EMAILS_PER_PAGE);

      expect((await list()).hasMore).toBe(false);
    });

    it.each(['0', '-1', 'abc', '99999999999', '1;DROP'])(
      'answers 400 for after=%s',
      async (after) => {
        const { status } = await call(
          'get',
          `/emails?after=${encodeURIComponent(after)}`,
          rahim,
        );
        expect(status).toBe(400);
      },
    );
  });
});
