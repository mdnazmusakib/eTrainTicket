const { createTestGateway } = require('../../src/adapters/payment/testGateway');
const { createEventBus } = require('../../src/events/eventBus');
const { SeatsGoneError } = require('../../src/lib/errors');
const { createSeatLock } = require('../../src/lib/seatLock');
const bookingRepository = require('../../src/repositories/booking.repository');
const ticketCounterRepository = require('../../src/repositories/ticketCounter.repository');
const { createBookingService } = require('../../src/services/booking.service');
const { createSeatSale } = require('../../src/services/seatSale.service');
const {
  createBookingLifecycle,
} = require('../../src/services/bookingLifecycle.service');
const {
  createSeatUpgradeService,
} = require('../../src/services/seatUpgrade.service');
const { createPaymentService } = require('../../src/services/payment.service');
const {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createMemoryLockStore } = require('../helpers/lockStores');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');

jest.setTimeout(60_000);

const MINUTE = 60_000;

describe('rules of the booking tables', () => {
  let prisma;
  let users;
  let trip;
  let currentTime;

  /** The services with this database client. */
  function createServices(client = prisma) {
    const now = () => currentTime;
    const events = createEventBus();
    const bookingLifecycle = createBookingLifecycle({
      prisma: client,
      events,
      now,
    });
    const bookingService = createBookingService({
      prisma: client,
      seatSale: createSeatSale({
        prisma: client,
        seatLock: createSeatLock({ store: createMemoryLockStore() }),
        now,
      }),
      bookingLifecycle,
      events,
      now,
    });

    const paymentService = createPaymentService({
      prisma: client,
      bookingLifecycle,
      seatUpgradeService: createSeatUpgradeService({
        prisma: client,
        events,
        now,
      }),
      gateways: { TEST: createTestGateway({ now, isProduction: false }) },
      events,
      now,
    });

    return {
      ...bookingLifecycle,
      hold: bookingService.hold,
      startPayment: (userId, id) =>
        paymentService.start(userId, id, {
          idempotencyKey: `key-${id}`,
          provider: 'TEST',
        }),
    };
  }

  const holdInput = (numbers, change) => ({
    tripId: trip.tripId,
    from: 'CGP',
    to: 'DAC',
    class: 'SHOVAN',
    seats: numbers.map((seatNumber) => ({
      coachId: trip.coaches[0].id,
      seatNumber,
    })),
    ...change,
  });
  const waitMinutes = (minutes) => {
    currentTime = new Date(currentTime.getTime() + minutes * MINUTE);
  };
  const statusOf = async (id) =>
    (await prisma.booking.findUnique({ where: { id } })).status;

  /** Moves a booking without money. */
  function move(id, status) {
    const { transition } = createServices();
    return prisma.$transaction(async (tx) =>
      transition(tx, await bookingRepository.lockBooking(tx, id), status),
    );
  }

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    users = await insertPassengers(prisma, 3);
    trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('the database itself refuses', () => {
    it('the same seat twice on one part of the route (R8.3)', async () => {
      const { id } = await createServices().hold(users[0].id, holdInput([1]));
      const [taken] = await prisma.seatReservation.findMany({
        where: { bookingSeat: { bookingId: id } },
      });

      await expect(
        prisma.seatReservation.create({ data: taken }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('a fifth ticket on one day (BR-08)', async () => {
      const day = { nid: '1234567890', purchaseDate: new Date('2026-12-14') };

      await expect(
        prisma.dailyTicketCount.create({ data: { ...day, count: 5 } }),
      ).rejects.toThrow('DailyTicketCount_count_check');
    });

    it('two seats for one standing ticket (BR-22)', async () => {
      const { id } = await createServices().hold(users[0].id, holdInput([1]));
      const insert = (seatNumber, change) =>
        prisma.seatUpgrade.create({
          data: {
            bookingId: id,
            coachId: trip.coaches[0].id,
            seatNumber,
            fromStopIndex: 1,
            status: 'HELD',
            pricePaisa: 5_000,
            createdAt: currentTime,
            expiresAt: currentTime,
            ...change,
          },
        });
      await insert(1, { status: 'EXPIRED', endedAt: currentTime });
      await insert(2, { status: 'DONE', endedAt: currentTime });

      await expect(insert(3)).rejects.toMatchObject({ code: 'P2002' });
    });

    it('a train before its first station (R8.5)', async () => {
      await expect(
        prisma.trip.update({
          where: { id: trip.tripId },
          data: { currentStopIndex: -1 },
        }),
      ).rejects.toThrow('Trip_currentStopIndex_check');
    });

    it('more seats than the quota of a station (R7.8)', async () => {
      await expect(
        prisma.quotaAllocation.create({
          data: {
            tripId: trip.tripId,
            classCode: 'SHOVAN',
            boardingStopIndex: 0,
            total: 3,
            used: 4,
          },
        }),
      ).rejects.toThrow('QuotaAllocation_used_check');
    });

    it.each([
      ['a journey back', { toStopIndex: 0 }, 'Booking_stops_check'],
      [
        'a payment that never started',
        { status: 'PENDING_PAYMENT' },
        'Booking_payment_check',
      ],
      [
        'a paid booking without a PNR (R19)',
        { status: 'CONFIRMED' },
        'Booking_paid_pnr_check',
      ],
      ['a PNR that is easy to guess', { pnr: '1' }, 'Booking_pnr_check'],
    ])('%s', async (_, data, constraint) => {
      const { id } = await createServices().hold(users[0].id, holdInput([1]));

      await expect(
        prisma.booking.update({ where: { id }, data }),
      ).rejects.toThrow(constraint);
    });

    it.each([
      ['a refund of 0', { amountPaisa: 0 }, 'Refund_amount_check'],
      ['a deduction below 0', { deductionPaisa: -1 }, 'Refund_deduction_check'],
      [
        'a paid refund without a time',
        { status: 'PAID' },
        'Refund_paidAt_check',
      ],
      [
        'an open refund with a time',
        { paidAt: new Date() },
        'Refund_paidAt_check',
      ],
    ])('%s (R22.12)', async (_, change, constraint) => {
      const { id } = await createServices().hold(users[0].id, holdInput([1]));
      const payment = await prisma.payment.create({
        data: {
          bookingId: id,
          idempotencyKey: 'refund-check',
          provider: 'TEST',
          tranId: `refund-check-${id}`,
          amountPaisa: 40_300,
          createdAt: new Date(),
        },
      });

      await expect(
        prisma.refund.create({
          data: {
            paymentId: payment.id,
            reason: 'RELEASED',
            amountPaisa: 40_300,
            createdAt: new Date(),
            ...change,
          },
        }),
      ).rejects.toThrow(constraint);
    });
  });

  it('the database refuses the same email twice (R11.4)', async () => {
    const { id } = await createServices().hold(users[0].id, holdInput([1]));
    const data = {
      bookingId: id,
      type: 'PURCHASE_CONFIRMATION',
      toEmail: 'passenger0@example.com',
      sendAfter: NOON,
    };
    await prisma.emailOutbox.create({ data });

    await expect(prisma.emailOutbox.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  describe('one step fails (R5.4)', () => {
    /** A client whose queries for one table fail. */
    const failOn = (table, operation) =>
      prisma.$extends({
        query: {
          [table]: {
            [operation]: () => Promise.reject(new Error('simulated failure')),
          },
        },
      });

    it('saves nothing when the last step of a hold fails', async () => {
      const { hold } = createServices(failOn('seatReservation', 'createMany'));

      await expect(hold(users[0].id, holdInput([1]))).rejects.toThrow(
        'simulated failure',
      );

      expect(await prisma.booking.count()).toBe(0);
      expect(await prisma.dailyTicketCount.count()).toBe(0);
    });

    it('changes nothing when the last step of a release fails', async () => {
      const { id } = await createServices().hold(users[0].id, holdInput([1]));
      const { release } = createServices(failOn('booking', 'update'));

      await expect(release(users[0].id, id)).rejects.toThrow(
        'simulated failure',
      );

      expect(await statusOf(id)).toBe('HELD');
      expect(await prisma.seatReservation.count()).toBe(9);
      expect((await prisma.dailyTicketCount.findFirst()).count).toBe(1);
    });

    it('saves no ticket email when the ticket itself is not saved (R11.1)', async () => {
      const { hold, startPayment } = createServices();
      const { id } = await hold(users[0].id, holdInput([1]));
      await startPayment(users[0].id, id);
      const broken = failOn('booking', 'update');
      const { transition } = createServices(broken);
      // Read before the transaction, so no lock is open. An email that is saved
      // outside of the transaction then stays, and does not wait for this lock.
      const booking = await bookingRepository.lockBooking(prisma, id);

      await expect(
        broken.$transaction((tx) => transition(tx, booking, 'CONFIRMED')),
      ).rejects.toThrow('simulated failure');

      expect(await statusOf(id)).toBe('PENDING_PAYMENT');
      expect(await prisma.emailOutbox.count()).toBe(0);
    });
  });

  it('keeps the counters equal to the real tickets (R4.3, R5.3)', async () => {
    const services = createServices();
    const quotaTrip = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
    const holdInQuota = (user, numbers) =>
      services.hold(user.id, {
        ...holdInput(numbers),
        tripId: quotaTrip.tripId,
        seats: numbers.map((seatNumber) => ({
          coachId: quotaTrip.coaches[0].id,
          seatNumber,
        })),
      });

    const released = await holdInQuota(users[0], [1, 2]);
    const paid = await holdInQuota(users[0], [3]);
    await holdInQuota(users[1], [4, 5, 6]);
    await services.release(users[0].id, released.id);
    await services.startPayment(users[0].id, paid.id);
    await move(paid.id, 'CONFIRMED');
    waitMinutes(8);
    expect(await services.expireOverdue()).toBe(1);
    await holdInQuota(users[2], [4, 5]);

    // 1 paid ticket and 2 held ones.
    const kept = await prisma.bookingSeat.count({
      where: {
        booking: { status: { in: ['HELD', 'PENDING_PAYMENT', 'CONFIRMED'] } },
      },
    });
    const days = await prisma.dailyTicketCount.findMany();
    const quotas = await prisma.quotaAllocation.findMany();

    expect(kept).toBe(3);
    expect(days.map(({ count }) => count).sort()).toEqual([0, 1, 2]);
    expect(quotas.map(({ used }) => used)).toEqual([3]);
    // 9 parts from Chattogram to Dhaka for each ticket.
    expect(await prisma.seatReservation.count()).toBe(3 * 9);
  });

  it('never adds more than 4 tickets for two trains at the same moment (R4.2)', async () => {
    const day = { nid: '1234567890', purchaseDate: new Date('2026-12-14') };
    const add = (amount) =>
      prisma.$transaction((tx) =>
        ticketCounterRepository.addTickets(tx, day, amount),
      );

    const answers = await Promise.all([add(3), add(2)]);

    expect(answers.sort()).toEqual([false, true]);
    const { count } = await prisma.dailyTicketCount.findFirst();
    expect([2, 3]).toContain(count);
  });

  describe('holds that are over (R3.4)', () => {
    it('ends only these, and only once', async () => {
      const { hold, expireOverdue } = createServices();
      const old = await hold(users[0].id, holdInput([1]));
      waitMinutes(1);
      const young = await hold(users[1].id, holdInput([2]));
      waitMinutes(7);

      expect(await expireOverdue()).toBe(1);
      expect(await expireOverdue()).toBe(0);

      expect(await statusOf(old.id)).toBe('EXPIRED');
      expect(await statusOf(young.id)).toBe('HELD');
    });

    it('never ends a paid ticket', async () => {
      const { hold, startPayment, expireOverdue } = createServices();
      const { id } = await hold(users[0].id, holdInput([1]));
      await startPayment(users[0].id, id);
      await move(id, 'CONFIRMED');
      waitMinutes(60);

      expect(await expireOverdue()).toBe(0);
      expect(await statusOf(id)).toBe('CONFIRMED');
    });

    it('asks again after the lock: a payment that started in between wins', async () => {
      const { hold, startPayment, expireOverdue } = createServices();
      const { id } = await hold(users[0].id, holdInput([1]));
      waitMinutes(8);
      // The job has found the hold, and in the next moment the user gets the
      // payment time.
      const findOverdueIds = bookingRepository.findOverdueIds;
      jest
        .spyOn(bookingRepository, 'findOverdueIds')
        .mockImplementation(async (...args) => {
          const ids = await findOverdueIds(...args);
          waitMinutes(-1);
          await startPayment(users[0].id, id);
          waitMinutes(1);
          return ids;
        });

      expect(await expireOverdue()).toBe(0);
      expect(await statusOf(id)).toBe('PENDING_PAYMENT');
    });

    it('goes on when one booking makes a problem', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const { hold, expireOverdue } = createServices();
      const broken = await hold(users[0].id, holdInput([1]));
      const good = await hold(users[1].id, holdInput([2]));
      // Simulates a bug: this counter is gone, so nothing can be given back.
      await prisma.dailyTicketCount.deleteMany({
        where: { nid: users[0].nid },
      });
      waitMinutes(8);

      expect(await expireOverdue()).toBe(1);
      expect(await statusOf(good.id)).toBe('EXPIRED');
      expect(await statusOf(broken.id)).toBe('HELD');
      expect(console.error).toHaveBeenCalledTimes(1);
    });
  });

  it('never pays for a booking that has lost its seats (BR-15)', async () => {
    const { hold, expireOverdue } = createServices();
    const { id } = await hold(users[0].id, holdInput([1]));
    waitMinutes(8);
    await expireOverdue();
    await hold(users[1].id, holdInput([1]));

    await expect(move(id, 'CONFIRMED')).rejects.toThrow(SeatsGoneError);
    expect(await statusOf(id)).toBe('EXPIRED');
  });
});
