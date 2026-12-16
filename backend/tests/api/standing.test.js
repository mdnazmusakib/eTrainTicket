const { randomUUID } = require('node:crypto');

const request = require('supertest');

const holidayTrainRepository = require('../../src/repositories/holidayTrain.repository');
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
const { PEOPLE, bearer, insertUser } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
/** Half of 383 is 192, so the maximum counts. */
const PRICE = 12_000;
const ONLINE_PRICE = 14_000;
/** 27 hours before: 25% would be 30 taka, but the minimum is 40 (R22.2). */
const REFUND = 8_000;
const SALMA = {
  name: 'Salma Khatun',
  phone: '01912345678',
  nid: '5555555555555',
};

describe('standing tickets (R8.4, R9.6, R12, BR-21, BR-23)', () => {
  let prisma;
  let app;
  let services;
  let mails;
  let currentTime;
  let staff;
  let users;
  let rahim;
  let trip;

  const call = (method, path, user = rahim) => {
    const sent = request(app)[method](`/api${path}`);
    return sent.set('Authorization', bearer(user.id, currentTime));
  };
  const journey = (change) => ({
    tripId: trip.tripId,
    from: 'CGP',
    to: 'DAC',
    class: 'SHOVAN',
    ...change,
  });
  const hold = (user = rahim, change = {}) =>
    call('post', '/bookings/standing', user).send(journey(change));
  const holdSeats = (numbers, user = rahim) =>
    call('post', '/bookings', user).send(
      journey({
        seats: numbers.map((seatNumber) => ({
          coachId: trip.coaches[0].id,
          seatNumber,
        })),
      }),
    );
  const sell = (change = {}) =>
    call('post', '/counter/sales/standing', staff).send({
      ...journey(),
      ...SALMA,
      ...change,
    });

  async function expectOk(sent, status = 200) {
    const response = await sent;
    expect({ status: response.status, error: response.body.error }).toEqual({
      status,
    });
    return response.body;
  }
  const book = async (...args) => (await expectOk(hold(...args), 201)).booking;
  async function expectRefused(sent, code, status = 409) {
    const { status: real, body } = await sent;
    expect({ status: real, code: body.error?.code }).toEqual({ status, code });
    return body.error;
  }
  const codesOf = (answers) =>
    answers.map(({ body }) => body.error?.code ?? 'OK').sort();

  const startPayment = async (user, { id }) =>
    (
      await expectOk(
        call('post', `/bookings/${id}/payments`, user)
          .set('Idempotency-Key', randomUUID())
          .send({ provider: 'TEST' }),
        201,
      )
    ).paymentUrl
      .split('/')
      .at(-1);
  const click = (tranId, action = 'PAY') =>
    request(app).post(`/api/test-gateway/payments/${tranId}`).send({ action });
  async function buy(user = rahim, change = {}) {
    const booking = await book(user, change);
    await click(await startPayment(user, booking));
    return (await expectOk(call('get', `/bookings/${booking.id}`, user)))
      .booking;
  }

  const readMap = async (user = rahim, change = {}) => {
    const { tripId, ...query } = journey(change);
    const { seatMap } = await expectOk(
      call(
        'get',
        `/trips/${tripId}/seat-map?${new URLSearchParams(query)}`,
        user,
      ),
    );
    return seatMap;
  };
  const countFree = async (change) =>
    (await readMap(rahim, change)).standing.freePlaces;
  const readTrip = async (path, user) =>
    (
      await expectOk(
        call('get', `${path}?from=CGP&to=DAC&date=${TOMORROW}`, user),
      )
    ).trips.find(({ train }) => train.number === 703);
  /** What is still taken in the database, when nobody has a ticket. */
  const readCounters = async () => ({
    places: (await prisma.standingCount.aggregate({ _sum: { used: true } }))
      ._sum.used,
    people: await prisma.standingPassenger.count(),
    tickets: (
      await prisma.dailyTicketCount.aggregate({ _sum: { count: true } })
    )._sum.count,
  });
  const NOTHING = { places: 0, people: 0, tickets: 0 };
  /** The train has only so many coaches to stand in. The others get another class. */
  const leaveCoaches = (count) =>
    prisma.coach.updateMany({
      where: { id: { in: trip.coaches.slice(count).map(({ id }) => id) } },
      data: { classCode: 'S_CHAIR' },
    });

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    users = await insertPassengers(prisma, 12);
    [rahim] = users;
    staff = await insertUser(prisma, {
      ...PEOPLE.KARIM,
      role: 'COUNTER_STAFF',
    });
    trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
  });

  beforeEach(async () => {
    currentTime = NOON;
    await clearBookings(prisma);
    await prisma.coach.updateMany({
      where: { id: { in: trip.coaches.map(({ id }) => id) } },
      data: { classCode: 'SHOVAN' },
    });
    await prisma.trip.updateMany({
      data: {
        cancelledAt: null,
        cancelReason: null,
        specialOccasion: false,
        removedAt: null,
      },
    });
    ({ app, services, mails } = createTestApp({
      prisma,
      now: () => currentTime,
    }));
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('the offer', () => {
    it('the search and the seat page show the price and the free places', async () => {
      const online = { phase: 'OPEN', farePaisa: ONLINE_PRICE, freePlaces: 30 };

      expect((await readTrip('/trips')).standing).toEqual(online);
      expect((await readMap()).standing).toEqual(online);
      expect((await readTrip('/counter/trips', staff)).standing).toEqual({
        ...online,
        farePaisa: PRICE,
      });
    });

    it('costs half of the higher fare on a holiday train, at most 120', async () => {
      await prisma.trip.updateMany({ data: { specialOccasion: true } });
      const { standing } = await readMap(rahim, { from: 'BHA' });

      // 60% of 283 km x 1.35 + 20% = 275.08, and half of it is 137.5 -> 120
      expect(standing.farePaisa).toBe(ONLINE_PRICE);
      expect((await book()).isRefundable).toBe(false);
    });

    it('a train without SHOVAN coaches has none', async () => {
      await leaveCoaches(0);

      expect((await readTrip('/trips')).standing).toBeNull();
      await expectRefused(hold(), 'STANDING_FULL');
    });
  });

  describe('when they are sold', () => {
    it('from 00:00 on the day before the journey', async () => {
      const first = new Date('2026-12-13T18:00:00Z');
      currentTime = new Date(first.getTime() - 1);
      expect((await readMap()).standing).toMatchObject({
        phase: 'NOT_OPEN',
        freePlaces: 0,
      });
      await expectRefused(hold(), 'STANDING_NOT_OPEN');
      await expectRefused(sell(), 'STANDING_NOT_OPEN');

      currentTime = first;
      await book();
      await expectOk(sell(), 201);
    });

    it('online until 30 minutes before, at the counter until the train leaves', async () => {
      const departure = new Date(`${TOMORROW}T09:00:00Z`);
      currentTime = new Date(departure.getTime() - 30 * MINUTE);
      await expectRefused(hold(), 'SALE_CLOSED');
      await expectOk(sell(), 201);

      currentTime = departure;
      await expectRefused(sell({ nid: '6666666666' }), 'SALE_CLOSED');
    });

    it('not for a cancelled train', async () => {
      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { cancelledAt: NOON, cancelReason: 'Flood' },
      });

      await expectRefused(hold(), 'SALE_CANCELLED');
      await expectRefused(sell(), 'SALE_CANCELLED');
    });
  });

  describe('buying online', () => {
    it('is held, paid, and real, with a coach but no seat', async () => {
      const held = await book();
      expect(held).toMatchObject({
        status: 'HELD',
        remainingMs: 8 * MINUTE,
        isStanding: true,
        isRefundable: true,
        totalPaisa: ONLINE_PRICE,
        seats: [{ label: 'Standing, coach KA', seatNumber: null }],
      });

      await click(await startPayment(rahim, held));
      const { booking } = await expectOk(call('get', `/bookings/${held.id}`));
      expect(booking).toMatchObject({
        status: 'CONFIRMED',
        cancellation: { phase: 'OPEN', refundPaisa: REFUND },
      });

      const check = await expectOk(call('get', `/tickets/${booking.pnr}`));
      expect(check).toMatchObject({
        result: 'VALID',
        ticket: {
          seats: [{ type: 'STANDING', label: 'Standing, coach KA' }],
        },
      });
    });

    it('the email says that there is no seat', async () => {
      await buy();
      await services.emailOutboxService.sendDue();

      expect(mails[0].text).toContain('You have no seat.');
      expect(mails[0].text).toContain('Place: Standing, coach KA');
    });

    it('takes no seat: all 56 of the coach are still free', async () => {
      await book();

      const { coaches } = await readMap();
      expect(coaches[0]).toMatchObject({ freeSeats: 56, takenSeats: {} });
    });

    it.each([
      ['class', { class: 'S_CHAIR' }],
      ['class', { class: 'SNIGDHA' }],
      ['to', { to: 'CGP' }],
      ['seats', { seats: [] }],
    ])('refuses a wrong %s (R12.1)', async (field, change) => {
      const { details } = await expectRefused(
        hold(rahim, change),
        'INVALID_INPUT',
        400,
      );
      expect(Object.keys(details)).toEqual([field]);
    });

    it('is only for passengers with a checked email', async () => {
      const guest = await request(app)
        .post('/api/bookings/standing')
        .send(journey());
      expect(guest.status).toBe(401);
      await expectRefused(
        call('post', '/counter/sales/standing').send(journey()),
        'FORBIDDEN',
        403,
      );
    });

    it('has the same rules for holds as a seat', async () => {
      const other = await findCoaches(prisma, 701, '2026-12-15', 'SHOVAN');
      await book();

      await expectRefused(
        hold(rahim, { tripId: other.tripId }),
        'HOLD_ON_OTHER_TRAIN',
      );
    });
  });

  describe('at most 5 in a coach at the same time (R12.2)', () => {
    it('fills the coaches evenly', async () => {
      for (const user of users.slice(0, 7)) {
        await book(user);
      }

      const places = await prisma.bookingSeat.groupBy({
        by: ['coachId'],
        _count: true,
      });
      expect(places.map(({ _count }) => _count).sort()).toEqual([
        1, 1, 1, 1, 1, 2,
      ]);
    });

    it('refuses the 6th, but sells the place again after somebody gets off', async () => {
      await leaveCoaches(1);
      for (const user of users.slice(0, 4)) {
        await book(user);
      }
      // From Chattogram only to Laksam.
      await book(users[4], { to: 'LKS' });
      expect(await countFree()).toBe(0);
      expect(await countFree({ from: 'LKS' })).toBe(1);

      await expectRefused(hold(users[5]), 'STANDING_FULL');
      // One station together with the 5 is enough.
      await expectRefused(hold(users[5], { from: 'GNB' }), 'STANDING_FULL');
      await book(users[5], { from: 'LKS' });
      expect(await countFree({ from: 'LKS' })).toBe(0);
    });

    it('the refused person loses no ticket of the day', async () => {
      await leaveCoaches(1);
      for (const user of users.slice(0, 5)) {
        await book(user);
      }

      await expectRefused(sell(), 'STANDING_FULL');
      expect(
        await prisma.dailyTicketCount.findFirst({ where: { nid: SALMA.nid } }),
      ).toBeNull();
    });

    it('of 10 people at the same moment, exactly 5 get a place (R12.3)', async () => {
      await leaveCoaches(1);

      const answers = await Promise.all(
        users.slice(0, 10).map((user) => hold(user)),
      );

      expect(codesOf(answers)).toEqual([
        ...Array(5).fill('OK'),
        ...Array(5).fill('STANDING_FULL'),
      ]);
      expect(await prisma.booking.count()).toBe(5);
    });

    it('nobody is refused while the next coach has free places', async () => {
      await leaveCoaches(2);

      const answers = await Promise.all(
        users.slice(0, 10).map((user) => hold(user)),
      );

      expect(codesOf(answers)).toEqual(Array(10).fill('OK'));
    });

    it('the database itself refuses the 6th', async () => {
      const [{ id: coachId }] = trip.coaches;

      await expect(
        prisma.standingCount.create({
          data: { coachId, segmentIndex: 0, used: 6 },
        }),
      ).rejects.toThrow('StandingCount_used_check');
    });

    it('the database refuses a standing ticket in another class', async () => {
      const { id } = await book();

      await expect(
        prisma.booking.update({
          where: { id },
          data: { classCode: 'S_CHAIR' },
        }),
      ).rejects.toThrow('Booking_isStanding_check');
    });
  });

  describe('one for each person, and 4 tickets a day (BR-08, BR-21)', () => {
    it('refuses a second one for the same train, online and at the counter', async () => {
      await book();

      await expectRefused(hold(), 'STANDING_TWICE');
      const { message } = await expectRefused(
        sell({ nid: rahim.nid }),
        'STANDING_TWICE',
      );
      expect(message).toContain('This NID');
    });

    it('knows the NID with and without the year of birth', async () => {
      await expectOk(sell(), 201);

      await expectRefused(sell({ nid: `1990${SALMA.nid}` }), 'STANDING_TWICE');
    });

    it('allows another train, and seats on the same train', async () => {
      const other = await findCoaches(prisma, 741, TOMORROW, 'SHOVAN');
      await expectOk(sell(), 201);

      await expectOk(sell({ tripId: other.tripId }), 201);
      await buy();
      await expectOk(holdSeats([1, 2, 3]), 201);
    });

    it('counts for the 4 tickets of the day, on both sides', async () => {
      await expectOk(holdSeats([1, 2, 3]), 201);
      await expectOk(sell({ nid: rahim.nid }), 201);
      await expectRefused(holdSeats([4]), 'DAILY_LIMIT');

      await expectOk(holdSeats([5, 6, 7, 8], users[1]), 201);
      await expectRefused(hold(users[1]), 'DAILY_LIMIT');
      await expectRefused(sell({ nid: users[1].nid }), 'DAILY_LIMIT');
    });

    it('one NID online and at the counter at the same moment gets one', async () => {
      const answers = await Promise.all([
        hold(),
        sell({ nid: rahim.nid }),
        sell({ nid: rahim.nid }),
      ]);

      expect(codesOf(answers)).toEqual([
        'OK',
        'STANDING_TWICE',
        'STANDING_TWICE',
      ]);
      expect(await readCounters()).toMatchObject({ people: 1, tickets: 1 });
    });
  });

  describe('giving the place back', () => {
    it('after a release, and the person can buy again', async () => {
      const { id } = await book();
      await expectOk(call('post', `/bookings/${id}/release`));

      expect(await readCounters()).toEqual(NOTHING);
      expect(await countFree()).toBe(30);
      await expectOk(sell({ nid: rahim.nid }), 201);
    });

    it('after 8 minutes', async () => {
      await book();
      currentTime = new Date(NOON.getTime() + 8 * MINUTE);

      expect(await countFree()).toBe(30);
      expect(await readCounters()).toEqual(NOTHING);
    });

    it('after the cancellation at the counter, with 80 of 120 taka back', async () => {
      const { booking } = await expectOk(sell(), 201);
      expect(booking).toMatchObject({
        isStanding: true,
        totalPaisa: PRICE,
        seats: [{ label: 'Standing, coach KA' }],
      });

      const { booking: cancelled } = await expectOk(
        call('post', '/counter/tickets/cancel', staff).send({
          pnr: booking.pnr,
          nid: SALMA.nid,
          refundPaisa: REFUND,
        }),
      );
      expect(cancelled.refund.amountPaisa).toBe(REFUND);
      expect(await readCounters()).toEqual(NOTHING);
      await expectOk(sell(), 201);
    });

    it('when the railway cancels the train, with everything back', async () => {
      await buy();
      await expectOk(sell(), 201);
      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { cancelledAt: NOON, cancelReason: 'Flood' },
      });

      await services.tripCancellationService.cancelBookings();

      expect(await readCounters()).toEqual(NOTHING);
      const refunds = await prisma.refund.findMany({
        orderBy: { amountPaisa: 'asc' },
      });
      expect(refunds.map(({ amountPaisa }) => amountPaisa)).toEqual([
        PRICE,
        ONLINE_PRICE,
      ]);
    });
  });

  describe('money that comes after the end (BR-15)', () => {
    async function payLate(prepare = async () => {}) {
      const booking = await book();
      const tranId = await startPayment(rahim, booking);
      // The user pays in time, but we hear about it only after the end.
      currentTime = new Date(NOON.getTime() + 8.5 * MINUTE);
      await click(tranId, 'PAY_SLOWLY');
      currentTime = new Date(currentTime.getTime() + 2 * MINUTE);
      await services.bookingLifecycle.expireOverdue();
      await prepare();
      await services.paymentService.settle(tranId);
      return (await expectOk(call('get', `/bookings/${booking.id}`))).booking;
    }

    it('gets the place again when it is free', async () => {
      expect((await payLate()).status).toBe('CONFIRMED');
      expect(await readCounters()).toMatchObject({ people: 1, tickets: 1 });
    });

    it('goes back when the coach is full now', async () => {
      await leaveCoaches(1);
      const booking = await payLate(async () => {
        for (const user of users.slice(1, 6)) {
          await book(user);
        }
      });

      expect(booking).toMatchObject({
        status: 'EXPIRED',
        refunds: [{ amountPaisa: ONLINE_PRICE }],
      });
      expect(await readCounters()).toMatchObject({ people: 5, tickets: 5 });
    });

    it('goes back when the person has bought one at the counter', async () => {
      const booking = await payLate(() =>
        expectOk(sell({ nid: rahim.nid }), 201),
      );

      expect(booking.status).toBe('EXPIRED');
      expect(await readCounters()).toMatchObject({ people: 1, tickets: 1 });
    });
  });

  it('the organizer cannot remove a day with standing passengers', async () => {
    await prisma.trip.update({
      where: { id: trip.tripId },
      data: { specialOccasion: true },
    });
    const remove = () =>
      holidayTrainRepository.removeEmptyTrips(prisma, [trip.tripId], NOON);
    const { id } = await book();

    expect(await remove()).toEqual([]);
    await expectOk(call('post', `/bookings/${id}/release`));
    expect(await remove()).toEqual([trip.tripId]);
  });
});
