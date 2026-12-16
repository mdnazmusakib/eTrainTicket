const { randomUUID } = require('node:crypto');
const { setTimeout } = require('node:timers/promises');

const request = require('supertest');

const { REFUND_PAYOUT_MINUTES } = require('../../src/config/business');
const { lockBooking } = require('../../src/repositories/booking.repository');
const emailOutboxRepository = require('../../src/repositories/emailOutbox.repository');
const refundRepository = require('../../src/repositories/refund.repository');
const {
  IN_SIX_DAYS,
  NOON,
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
const HOUR = 60 * MINUTE;

describe('cancel a paid ticket (R21.4, R22)', () => {
  let prisma;
  let app;
  let services;
  let mails;
  let refundGateway;
  let currentTime;
  let rahim;
  let karim;
  let trip;
  let departureAt;

  const call = (method, path, user) => {
    const agent = request(app);
    const sent = agent[method](`/api${path}`);
    return user
      ? sent.set('Authorization', bearer(user.id, currentTime))
      : sent;
  };
  /** The clock of the server: so many hours before the train leaves. */
  const goTo = (hours) => {
    currentTime = new Date(departureAt.getTime() - hours * HOUR);
  };

  const hold = (user, numbers) =>
    call('post', '/bookings', user).send({
      tripId: trip.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({
        coachId: trip.coaches[0].id,
        seatNumber,
      })),
    });
  async function startPayment(user, id) {
    const { body } = await call('post', `/bookings/${id}/payments`, user)
      .set('Idempotency-Key', randomUUID())
      .send({ provider: 'TEST' });
    return body.paymentUrl.split('/').at(-1);
  }
  const pay = (tranId) =>
    request(app)
      .post(`/api/test-gateway/payments/${tranId}`)
      .send({ action: 'PAY' });
  const read = async (user, id) =>
    (await call('get', `/bookings/${id}`, user)).body.booking;

  /** Holds and pays, like a user. */
  async function buy(user = rahim, numbers = [1]) {
    const { status, body } = await hold(user, numbers);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    await pay(await startPayment(user, body.booking.id));
    return read(user, body.booking.id);
  }

  const askCode = (id, user = rahim) =>
    call('post', `/bookings/${id}/cancel/code`, user);
  const getCode = async (user = rahim) => {
    const { body } = await call('get', '/sms', user);
    return body.messages[0].text.match(/\b\d{6}\b/)[0];
  };
  const cancel = (id, input, user = rahim) =>
    call('post', `/bookings/${id}/cancel`, user).send(input);
  /** All steps, like a user who sees the amount and types the code. */
  async function cancelTicket(id, user = rahim) {
    const { cancellation } = await read(user, id);
    expect((await askCode(id, user)).status).toBe(204);
    return cancel(
      id,
      { code: await getCode(user), refundPaisa: cancellation.refundPaisa },
      user,
    );
  }
  /** Until one question to the database waits for a lock. */
  async function waitForBlockedQuery() {
    for (;;) {
      const [{ count }] = await prisma.$queryRaw`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      if (count > 0) {
        return;
      }
      await setTimeout(20);
    }
  }
  const getSavedRefunds = () => prisma.refund.findMany();

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    trip = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
    ({ departureAt } = await prisma.trip.findUnique({
      where: { id: trip.tripId },
    }));
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    await prisma.smsLog.deleteMany();
    await prisma.otpCode.deleteMany();
    await prisma.trip.updateMany({ data: { specialOccasion: false } });
    currentTime = NOON;
    refundGateway = { payBack: jest.fn(async () => {}) };
    ({ app, services, mails } = createTestApp({
      prisma,
      now: () => currentTime,
      refundGateway,
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('what the user sees before', () => {
    it('is the amount, and how long it is valid', async () => {
      const { cancellation } = await buy();

      expect(cancellation).toEqual({
        phase: 'OPEN',
        percent: 10,
        deductionPaisa: 3_830,
        refundPaisa: 34_470,
        serviceChargePaisa: 2_000,
        validUntil: new Date(departureAt.getTime() - 48 * HOUR).toISOString(),
        trainFrom: 'CGP',
        trainDepartureAt: departureAt.toISOString(),
      });
    });

    it('counts from the first station, also for people who get on later (Sakib, 2026-12-16)', async () => {
      const { id } = await buy();
      const { trip: details } = await prisma.booking.findUnique({
        where: { id },
        include: {
          trip: {
            include: {
              train: {
                include: {
                  stops: {
                    orderBy: { stopIndex: 'asc' },
                    include: { station: true },
                  },
                },
              },
            },
          },
        },
      });
      // Between the first and the last station.
      expect(details.train.stops.length).toBeGreaterThan(2);
      await prisma.booking.update({
        where: { id },
        data: { fromStopIndex: 1 },
      });
      goTo(6);
      const late = await read(rahim, id);

      expect(Date.parse(late.departureAt)).toBeGreaterThan(
        departureAt.getTime(),
      );
      expect(late.cancellation).toMatchObject({
        percent: 75,
        trainFrom: 'CGP',
        trainDepartureAt: departureAt.toISOString(),
      });
      // At their own station, it is still more than 6 hours.
      currentTime = new Date(currentTime.getTime() + 1);
      expect((await read(rahim, id)).cancellation.phase).toBe('TOO_LATE');
    });

    it('is nothing for a ticket that is not paid', async () => {
      const { body } = await hold(rahim, [1]);

      expect(body.booking.cancellation).toBeNull();
    });
  });

  describe('POST /bookings/:id/cancel/code', () => {
    it('sends a code to the phone of the user, with the train and the amount', async () => {
      const { id, seats } = await buy();

      const { status } = await askCode(id);

      expect(status).toBe(204);
      const { body } = await call('get', '/sms', rahim);
      expect(body.messages).toHaveLength(1);
      expect(body.messages[0].phone).toBe(rahim.phone);
      expect(body.messages[0].text).toMatch(/^eTrainTicket: \d{6} is your/);
      expect(body.messages[0].text).toContain('(703)');
      expect(body.messages[0].text).toContain(seats[0].label);
      expect(body.messages[0].text).toContain('BDT 344.70');
      // Nothing is cancelled yet.
      expect((await read(rahim, id)).status).toBe('CONFIRMED');
    });

    it('sends at most 3 codes in 10 minutes (R15)', async () => {
      const { id } = await buy();
      for (let i = 0; i < 3; i += 1) {
        expect((await askCode(id)).status).toBe(204);
      }

      expect((await askCode(id)).status).toBe(429);
    });
  });

  describe('POST /bookings/:id/cancel', () => {
    it('cancels the ticket, and saves the refund without the service charge (R22.7, R22.12)', async () => {
      const { id, pnr, totalPaisa } = await buy();
      expect(totalPaisa).toBe(40_300);

      const { status, body } = await cancelTicket(id);

      expect(status).toBe(200);
      expect(body.booking).toMatchObject({
        id,
        status: 'CANCELLED',
        cancellation: null,
        refunds: [
          {
            reason: 'CANCELLED_BY_USER',
            status: 'PENDING',
            amountPaisa: 34_470,
            deductionPaisa: 3_830,
            paidAt: null,
          },
        ],
      });
      const check = await call('get', `/tickets/${pnr}`, karim);
      expect(check.body).toEqual({ result: 'REFUNDED', ticket: null });
    });

    it('moves the ticket from "upcoming" to "past" in the list', async () => {
      const { id } = await buy();
      await cancelTicket(id);

      const { body } = await call('get', '/bookings', rahim);

      expect(body.upcoming).toEqual([]);
      expect(body.past).toMatchObject([{ id, status: 'CANCELLED' }]);
    });

    it('gives everything back: the seats, the station quota and the daily limit', async () => {
      const { id } = await buy(rahim, [1, 2, 3, 4]);
      const changes = jest.fn();
      services.events.on('seats.changed', changes);
      expect((await hold(rahim, [5])).status).toBe(409);

      await cancelTicket(id);

      expect(changes).toHaveBeenCalledWith({ tripId: trip.tripId });
      expect(await prisma.seatReservation.count()).toBe(0);
      const [quota] = await prisma.quotaAllocation.findMany();
      expect(quota.used).toBe(0);
      const { body } = await call('get', '/bookings', rahim);
      expect(body.ticketsLeftToday).toBe(4);
      // Somebody else can buy the same seats at once.
      expect((await buy(karim, [1, 2, 3, 4])).status).toBe('CONFIRMED');
    });

    it('does not make the user wait for a new ticket (BR-32)', async () => {
      const { id } = await buy();
      await cancelTicket(id);

      expect((await buy()).status).toBe('CONFIRMED');
    });

    it('refuses a wrong code, and cancels nothing', async () => {
      const { id, cancellation } = await buy();
      await askCode(id);
      const code = await getCode();
      const wrong = code === '000000' ? '000001' : '000000';

      const { status, body } = await cancel(id, {
        code: wrong,
        refundPaisa: cancellation.refundPaisa,
      });

      expect([status, body.error.code]).toEqual([400, 'WRONG_CODE']);
      expect((await read(rahim, id)).status).toBe('CONFIRMED');
      expect(await getSavedRefunds()).toEqual([]);
    });

    it('refuses the right code after 5 wrong ones, and after 10 minutes', async () => {
      const { id, cancellation } = await buy();
      const { refundPaisa } = cancellation;
      await askCode(id);
      const code = await getCode();
      const wrong = code === '000000' ? '000001' : '000000';
      for (let i = 0; i < 5; i += 1) {
        await cancel(id, { code: wrong, refundPaisa });
      }
      expect((await cancel(id, { code, refundPaisa })).status).toBe(400);

      await askCode(id);
      const second = await getCode();
      currentTime = new Date(currentTime.getTime() + 10 * MINUTE);

      expect((await cancel(id, { code: second, refundPaisa })).status).toBe(
        400,
      );
      expect(await getSavedRefunds()).toEqual([]);
    });

    it('refuses the code of another ticket, and the code for another action', async () => {
      const first = await buy(rahim, [1]);
      const second = await buy(rahim, [2]);
      const { refundPaisa } = first.cancellation;
      await askCode(first.id);
      const code = await getCode();

      const { body } = await cancel(second.id, { code, refundPaisa });

      expect(body.error.code).toBe('WRONG_CODE');
      expect((await read(rahim, second.id)).status).toBe('CONFIRMED');
      const confirmPhone = await call(
        'post',
        '/profile/phone/confirm',
        rahim,
      ).send({ code });
      expect(confirmPhone.status).toBe(400);
      // For its own ticket, it still works.
      expect((await cancel(first.id, { code, refundPaisa })).status).toBe(200);
    });

    it('asks again when the refund became smaller while the user was typing', async () => {
      const { id } = await buy();
      goTo(48);
      const { cancellation } = await read(rahim, id);
      await askCode(id);
      const code = await getCode();
      currentTime = new Date(currentTime.getTime() + 1);

      const { status, body } = await cancel(id, {
        code,
        refundPaisa: cancellation.refundPaisa,
      });

      expect([status, body.error.code]).toEqual([409, 'REFUND_CHANGED']);
      const fresh = await read(rahim, id);
      expect(fresh).toMatchObject({
        status: 'CONFIRMED',
        cancellation: { percent: 25, refundPaisa: 28_725 },
      });
      // The same code works with the new amount.
      const again = await cancel(id, { code, refundPaisa: 28_725 });
      expect(again.body.booking.refunds).toMatchObject([
        { amountPaisa: 28_725, deductionPaisa: 9_575 },
      ]);
    });

    it('is possible until exactly 6 hours before, and not later (R22.5)', async () => {
      const first = await buy(rahim, [1]);
      const second = await buy(rahim, [2]);
      goTo(6);
      await askCode(second.id);
      const code = await getCode();
      expect((await cancelTicket(first.id)).status).toBe(200);
      currentTime = new Date(currentTime.getTime() + 1);

      const late = await askCode(second.id);
      const lateCancel = await cancel(second.id, { code, refundPaisa: 9_575 });

      expect([late.status, late.body.error.code]).toEqual([409, 'TOO_LATE']);
      expect(lateCancel.body.error.code).toBe('TOO_LATE');
      expect((await read(rahim, second.id)).status).toBe('CONFIRMED');
    });

    it('is not possible for a holiday train (R22.10)', async () => {
      const { id } = await buy();
      await askCode(id);
      const code = await getCode();
      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { specialOccasion: true },
      });

      expect((await read(rahim, id)).cancellation.phase).toBe('NO_REFUNDS');
      expect((await askCode(id)).body.error.code).toBe('NO_REFUNDS');
      const { status, body } = await cancel(id, { code, refundPaisa: 34_470 });
      expect([status, body.error.code]).toEqual([409, 'NO_REFUNDS']);
      expect(await getSavedRefunds()).toEqual([]);
    });

    it('is not possible for an unpaid or a cancelled booking', async () => {
      const held = (await hold(rahim, [3])).body.booking;
      expect((await askCode(held.id)).body.error).toMatchObject({
        code: 'NOT_A_TICKET',
        message: 'Only paid tickets can be cancelled.',
      });
      await pay(await startPayment(rahim, held.id));
      await cancelTicket(held.id);

      const { status, body } = await cancel(held.id, {
        code: '123456',
        refundPaisa: 34_470,
      });

      expect(status).toBe(409);
      expect(body.error.message).toBe('This ticket is already cancelled.');
      expect(await getSavedRefunds()).toHaveLength(1);
    });

    it('gives one refund for 10 cancellations at the same moment', async () => {
      const { id, cancellation } = await buy(rahim, [1, 2]);
      await askCode(id);
      const input = {
        code: await getCode(),
        refundPaisa: cancellation.refundPaisa,
      };

      const answers = await Promise.all(
        Array.from({ length: 10 }, () => cancel(id, input)),
      );

      const statuses = answers.map(({ status }) => status);
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      expect(statuses.every((status) => status < 500)).toBe(true);
      expect(await getSavedRefunds()).toHaveLength(1);
      const [day] = await prisma.dailyTicketCount.findMany();
      expect(day.count).toBe(0);
    });

    it('sells a seat only once when it becomes free', async () => {
      const { id } = await buy(rahim, [1]);
      const others = [karim, rahim];
      const cancelled = cancelTicket(id);
      const early = await Promise.all(others.map((user) => hold(user, [1])));
      await cancelled;
      const late = await Promise.all(others.map((user) => hold(user, [1])));

      const won = [...early, ...late].filter(({ status }) => status === 201);
      expect(won.length).toBeLessThanOrEqual(1);
      const rows = await prisma.seatReservation.groupBy({
        by: ['bookingSeatId'],
      });
      expect(rows).toHaveLength(1);
    });

    it.each([
      ['the refund', refundRepository, 'insertRefund'],
      // The last step. The refund before it must disappear again.
      ['the email', emailOutboxRepository, 'insertEmails'],
    ])('changes nothing when %s fails', async (name, repository, step) => {
      const { id, cancellation } = await buy();
      await askCode(id);
      const input = {
        code: await getCode(),
        refundPaisa: cancellation.refundPaisa,
      };
      const seatRows = await prisma.seatReservation.count();
      jest.spyOn(console, 'error').mockImplementation(() => {});
      jest
        .spyOn(repository, step)
        .mockRejectedValueOnce(new Error('simulated'));

      const { status } = await cancel(id, input);

      expect(status).toBe(500);
      expect((await read(rahim, id)).status).toBe('CONFIRMED');
      expect(seatRows).toBeGreaterThan(0);
      expect(await prisma.seatReservation.count()).toBe(seatRows);
      expect(await getSavedRefunds()).toEqual([]);
      // The code is not used up either.
      expect((await cancel(id, input)).status).toBe(200);
    });

    it('asks for the time again when it had to wait for another change', async () => {
      const { id } = await buy();
      goTo(48);
      const { cancellation } = await read(rahim, id);
      await askCode(id);
      const input = {
        code: await getCode(),
        refundPaisa: cancellation.refundPaisa,
      };
      let sent;

      // Somebody else has the booking. The cancellation waits behind this lock.
      await prisma.$transaction(
        async (tx) => {
          await lockBooking(tx, id);
          sent = cancel(id, input).then((answer) => answer);
          await waitForBlockedQuery();
          currentTime = new Date(currentTime.getTime() + 1);
        },
        { timeout: 20_000 },
      );

      const { status, body } = await sent;
      expect([status, body.error?.code]).toEqual([409, 'REFUND_CHANGED']);
      expect(await getSavedRefunds()).toEqual([]);
    });
  });

  describe('who may do it', () => {
    it('answers 401 for guests, and 404 for the ticket of another user', async () => {
      const { id } = await buy();
      const input = { code: '123456', refundPaisa: 34_470 };

      expect((await askCode(id, null)).status).toBe(401);
      expect((await cancel(id, input, null)).status).toBe(401);
      expect((await askCode(id, karim)).status).toBe(404);
      expect((await cancel(id, input, karim)).status).toBe(404);
      expect(await prisma.smsLog.count()).toBe(0);
    });

    it.each([
      ['no code', { refundPaisa: 1 }],
      ['a code with letters', { code: '12345a', refundPaisa: 1 }],
      ['no amount', { code: '123456' }],
      ['a negative amount', { code: '123456', refundPaisa: -1 }],
      ['half a paisa', { code: '123456', refundPaisa: 1.5 }],
      ['an unknown field', { code: '123456', refundPaisa: 1, percent: 0 }],
    ])('answers 400 for %s', async (name, input) => {
      const { status } = await cancel(1, input);

      expect(status).toBe(400);
    });

    it('takes no higher amount from the page', async () => {
      const { id } = await buy();
      await askCode(id);

      const { body } = await cancel(id, {
        code: await getCode(),
        refundPaisa: 40_300,
      });

      expect(body.error.code).toBe('REFUND_CHANGED');
      expect(await getSavedRefunds()).toEqual([]);
    });

    it.each(['put', 'patch', 'delete'])(
      'has no way to change a ticket: %s (R22.9)',
      async (method) => {
        const { id, pnr } = await buy();

        for (const path of [`/bookings/${id}`, `/tickets/${pnr}`]) {
          const { status } = await call(method, path, rahim).send({
            class: 'AC_B',
            passenger: { name: 'Somebody Else', nid: '9999999999' },
          });
          expect(status).toBe(404);
        }
        expect(await read(rahim, id)).toMatchObject({ id, class: 'SHOVAN' });
      },
    );
  });

  describe('the payout (BR-41)', () => {
    const payDue = () => services.refundService.payDue();
    const waitForPayout = () => {
      currentTime = new Date(
        currentTime.getTime() + REFUND_PAYOUT_MINUTES * MINUTE,
      );
    };

    it('comes after 10 minutes, once, to the company that took the money', async () => {
      const { id } = await buy();
      await cancelTicket(id);
      const payment = await prisma.payment.findFirst();
      const [refund] = await getSavedRefunds();
      currentTime = new Date(currentTime.getTime() + 10 * MINUTE - 1);
      await payDue();
      expect(refundGateway.payBack).not.toHaveBeenCalled();
      currentTime = new Date(currentTime.getTime() + 1);

      await payDue();
      await payDue();

      expect(refundGateway.payBack.mock.calls).toEqual([
        [
          {
            refundId: refund.id,
            provider: 'TEST',
            valId: payment.valId,
            amountPaisa: 34_470,
          },
        ],
      ]);
      expect((await read(rahim, id)).refunds).toMatchObject([
        { status: 'PAID', paidAt: currentTime.toISOString() },
      ]);
    });

    it('tries again when the company does not answer, and does not stop the others', async () => {
      const first = await buy(rahim, [1]);
      const second = await buy(karim, [2]);
      await cancelTicket(first.id);
      await cancelTicket(second.id, karim);
      waitForPayout();
      jest.spyOn(console, 'error').mockImplementation(() => {});
      refundGateway.payBack.mockRejectedValueOnce(new Error('no answer'));

      await payDue();

      expect((await read(rahim, first.id)).refunds[0].status).toBe('PENDING');
      expect((await read(karim, second.id)).refunds[0].status).toBe('PAID');
      await payDue();
      expect((await read(rahim, first.id)).refunds[0].status).toBe('PAID');
    });

    it('sends one email when two servers run the job at the same moment', async () => {
      const { id } = await buy();
      await cancelTicket(id);
      waitForPayout();

      await Promise.all([payDue(), payDue(), payDue()]);

      const where = { type: 'REFUND_PAID' };
      expect(await prisma.emailOutbox.count({ where })).toBe(1);
    });

    it('also pays a second payment back, and then the ticket', async () => {
      // The user has paid twice: the second payment goes back in full (BR-15).
      const booking = await buy();
      const second = await prisma.payment.create({
        data: {
          bookingId: booking.id,
          idempotencyKey: randomUUID(),
          provider: 'TEST',
          tranId: randomUUID(),
          valId: randomUUID(),
          amountPaisa: 40_300,
          status: 'REFUNDED',
          createdAt: currentTime,
          finishedAt: currentTime,
          refund: {
            create: {
              reason: 'SECOND_PAYMENT',
              amountPaisa: 40_300,
              createdAt: currentTime,
            },
          },
        },
      });
      waitForPayout();
      await payDue();
      expect(refundGateway.payBack).toHaveBeenCalledWith(
        expect.objectContaining({ valId: second.valId, amountPaisa: 40_300 }),
      );

      await cancelTicket(booking.id);
      waitForPayout();
      await payDue();

      const { refunds } = await read(rahim, booking.id);
      expect(refunds.map(({ status }) => status)).toEqual(['PAID', 'PAID']);
    });
  });

  describe('emails', () => {
    it('tell about the cancellation and the payout, and no other email comes', async () => {
      const { id, pnr } = await buy();
      // The ticket email has not gone out yet, and now it would be wrong.
      await cancelTicket(id);
      await services.emailOutboxService.sendDue();

      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({
        to: rahim.email,
        subject: expect.stringMatching(/^Your ticket is cancelled: .*\(703\)$/),
      });
      for (const part of [
        'Paid: BDT 403',
        'Deduction: BDT 38.30',
        'Service charge, not refundable: BDT 20',
        'You get back: BDT 344.70',
        `/bookings/${id}`,
      ]) {
        expect(mails[0].text).toContain(part);
      }

      currentTime = new Date(
        currentTime.getTime() + REFUND_PAYOUT_MINUTES * MINUTE,
      );
      await services.refundService.payDue();
      await services.emailOutboxService.sendDue();
      expect(mails).toHaveLength(2);
      expect(mails[1].subject).toBe('Your refund is paid: BDT 344.70');

      // After the journey: no question about it.
      goTo(-72);
      await services.emailOutboxService.sendDue();
      expect(mails).toHaveLength(2);
      for (const { text } of mails) {
        for (const secret of [rahim.nid, rahim.phone, pnr]) {
          expect(text).not.toContain(secret);
        }
      }
    });
  });

  it('says "paid twice" for money that comes after the cancellation', async () => {
    const { body } = await hold(rahim, [1]);
    const first = await startPayment(rahim, body.booking.id);
    await pay(first);
    await cancelTicket(body.booking.id);
    const late = await prisma.payment.create({
      data: {
        bookingId: body.booking.id,
        idempotencyKey: randomUUID(),
        provider: 'TEST',
        tranId: randomUUID(),
        amountPaisa: 40_300,
        createdAt: currentTime,
      },
    });
    const gateway = services.paymentGateways.TEST;
    jest.spyOn(gateway, 'findResult').mockResolvedValue({
      status: 'PAID',
      tranId: late.tranId,
      valId: randomUUID(),
      amountPaisa: 40_300,
      currency: 'BDT',
    });

    await services.paymentService.settle(late.tranId);

    const { refunds } = await read(rahim, body.booking.id);
    expect(refunds.map(({ reason }) => reason)).toEqual([
      'CANCELLED_BY_USER',
      'SECOND_PAYMENT',
    ]);
  });
});
