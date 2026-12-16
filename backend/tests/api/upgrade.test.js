const { randomUUID } = require('node:crypto');

const request = require('supertest');

const { createJobs } = require('../../src/jobs');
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
const UPGRADE_PRICE = 5_000;
const SALMA = {
  name: 'Salma Khatun',
  phone: '01912345678',
  nid: '5555555555555',
};

/** A time in Bangladesh, on the day of the train. */
const at = (time) => new Date(`${TOMORROW}T${time}:00+06:00`);
/** The stops of train 703: it leaves CGP at 15:00 and is in FNN at 16:20. */
const START = { stopIndex: 0, time: '15:00' };
const FENI = { stopIndex: 1, time: '16:20' };
const GUNABATI = { stopIndex: 2, time: '16:36' };

/**
 * The train of these tests has one SHOVAN coach with only 2 seats. Nila sits on
 * seat 1 up to FNN. Omar sits on seat 2 up to the end. So at FNN one seat gets free.
 */
describe('from a standing ticket to a seat (R1.10 to R1.12, R8.5, R8.6, BR-22)', () => {
  let prisma;
  let app;
  let services;
  let mails;
  let currentTime;
  let staff;
  let tte;
  let secondTte;
  let rahim;
  let karim;
  let nila;
  let omar;
  let asha;
  let trip;

  const call = (method, path, user = rahim) => {
    const sent = request(app)[method](`/api${path}`);
    return sent.set('Authorization', bearer(user.id, currentTime));
  };

  async function expectOk(sent, status = 200) {
    const response = await sent;
    expect({ status: response.status, error: response.body.error }).toEqual({
      status,
    });
    return response.body;
  }
  async function expectRefused(sent, code, status = 409) {
    const { status: real, body } = await sent;
    expect({ status: real, code: body.error?.code }).toEqual({ status, code });
  }
  const codesOf = (answers) =>
    answers.map(({ body }) => body.error?.code ?? 'OK').sort();

  const startPayment = async (path, user) =>
    (
      await expectOk(
        call('post', `${path}/payments`, user)
          .set('Idempotency-Key', randomUUID())
          .send({ provider: 'TEST' }),
        201,
      )
    ).paymentUrl
      .split('/')
      .at(-1);
  const click = (tranId, action = 'PAY') =>
    request(app).post(`/api/test-gateway/payments/${tranId}`).send({ action });
  async function pay(path, user) {
    await click(await startPayment(path, user));
  }

  const journey = (change) => ({
    tripId: trip.tripId,
    from: 'CGP',
    to: 'DAC',
    class: 'SHOVAN',
    ...change,
  });
  async function buyStanding(user, change) {
    const { booking } = await expectOk(
      call('post', '/bookings/standing', user).send(journey(change)),
      201,
    );
    await pay(`/bookings/${booking.id}`, user);
    return booking.id;
  }
  async function buySeat(user, seatNumber, change) {
    const seats = [{ coachId: trip.coaches[0].id, seatNumber }];
    const { booking } = await expectOk(
      call('post', '/bookings', user).send(journey({ ...change, seats })),
      201,
    );
    await pay(`/bookings/${booking.id}`, user);
  }
  const sellStanding = async () =>
    (
      await expectOk(
        call('post', '/counter/sales/standing', staff).send({
          ...journey(),
          ...SALMA,
        }),
        201,
      )
    ).booking.id;

  const arrive = ({ stopIndex }, user = tte) =>
    call('post', `/tte/trips/${trip.tripId}/arrival`, user).send({ stopIndex });
  /** The train drives by the timetable up to this stop. */
  async function driveTo(lastStop) {
    for (const stop of [START, FENI, GUNABATI].slice(
      0,
      lastStop.stopIndex + 1,
    )) {
      currentTime = at(stop.time);
      await expectOk(arrive(stop));
    }
  }
  const take = (id, user = rahim) =>
    call('post', `/bookings/${id}/upgrade`, user);
  const readOffer = async (id, user = rahim) =>
    (await expectOk(call('get', `/bookings/${id}/upgrade`, user))).upgrade;
  const readBooking = async (id, user = rahim) =>
    (await expectOk(call('get', `/bookings/${id}`, user))).booking;
  const sellOnBoard = (bookingId) =>
    call('post', `/tte/trips/${trip.tripId}/upgrades`, tte).send({ bookingId });
  const readTrip = async () =>
    (await expectOk(call('get', `/tte/trips/${trip.tripId}`, tte))).trip;
  const passMinutes = (minutes) => {
    currentTime = new Date(currentTime.getTime() + minutes * MINUTE);
  };
  const countPlaces = async () =>
    (await prisma.standingCount.findMany({ orderBy: { segmentIndex: 'asc' } }))
      .map(({ used }) => used)
      .join('');
  const readPayments = () =>
    prisma.payment.findMany({
      where: { upgradeId: { not: null } },
      orderBy: { id: 'asc' },
      select: { status: true, refund: { select: { reason: true } } },
    });

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim, nila, omar, asha] = await insertPassengers(prisma, 5);
    staff = await insertUser(prisma, {
      ...PEOPLE.KARIM,
      role: 'COUNTER_STAFF',
    });
    tte = await insertUser(prisma, { ...PEOPLE.RAHIM, role: 'TTE' });
    secondTte = await insertUser(prisma, {
      name: 'Second Tte',
      email: 'tte2@example.com',
      phone: '01612345678',
      nid: '7777777777',
      role: 'TTE',
    });
    trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
    const [first, ...others] = trip.coaches;
    await prisma.coach.update({
      where: { id: first.id },
      data: { seatCount: 2 },
    });
    await prisma.coach.updateMany({
      where: { id: { in: others.map(({ id }) => id) } },
      data: { classCode: 'S_CHAIR' },
    });
  });

  beforeEach(async () => {
    currentTime = NOON;
    await clearBookings(prisma);
    await prisma.smsLog.deleteMany();
    await prisma.trip.updateMany({ data: { currentStopIndex: null } });
    ({ app, services, mails } = createTestApp({
      prisma,
      now: () => currentTime,
    }));
    await buySeat(nila, 1, { to: 'FNN' });
    await buySeat(omar, 2);
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('who may use the pages of the TTE', () => {
    it.each([
      ['get', '/tte/trips'],
      ['get', '/tte/cash'],
      ['get', '/tte/trips/1'],
      ['get', '/tte/trips/1/coaches/1'],
      ['post', '/tte/trips/1/arrival'],
      ['post', '/tte/trips/1/tickets/find'],
      ['post', '/tte/trips/1/upgrades'],
    ])('%s %s is only for a TTE', async (method, path) => {
      const guest = await request(app)[method](`/api${path}`);

      expect(guest.status).toBe(401);
      await expectRefused(call(method, path, rahim), 'FORBIDDEN', 403);
      await expectRefused(call(method, path, staff), 'FORBIDDEN', 403);
    });
  });

  describe('the button "Arrived"', () => {
    it('works only from the time in the timetable on, one station after the other', async () => {
      currentTime = at('14:59');
      await expectRefused(arrive(START), 'TOO_EARLY');
      currentTime = at('15:00');
      await expectRefused(arrive(FENI), 'ALREADY_MOVED');

      const { trip: started } = await expectOk(arrive(START));

      expect(started).toMatchObject({
        position: 'CGP',
        next: { stopIndex: 1, code: 'FNN', isOpen: false },
      });
      await expectRefused(arrive(START), 'ALREADY_MOVED');
      await expectRefused(arrive(FENI), 'TOO_EARLY');
    });

    it('two TTEs at the same moment move the train only one station', async () => {
      await buyStanding(rahim);
      await driveTo(START);
      currentTime = at(FENI.time);

      const answers = await Promise.all([
        arrive(FENI),
        arrive(FENI, secondTte),
      ]);

      expect(codesOf(answers)).toEqual(['ALREADY_MOVED', 'OK']);
      expect((await readTrip()).position).toBe('FNN');
      expect(await prisma.smsLog.count()).toBe(1);
    });

    it('ends at the last station, and the train leaves the list', async () => {
      currentTime = at('15:00');
      const listed = async () =>
        (await expectOk(call('get', '/tte/trips', tte))).trips.some(
          ({ id }) => id === trip.tripId,
        );
      expect(await listed()).toBe(true);

      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { currentStopIndex: 8 },
      });
      currentTime = at('20:45');
      const { trip: ended } = await expectOk(arrive({ stopIndex: 9 }));

      expect(ended).toMatchObject({ isAtEnd: true, next: null, standing: [] });
      expect(await listed()).toBe(false);
    });

    it('shows the timetable, but the time alone never moves the train or offers a seat', async () => {
      const bookingId = await buyStanding(rahim);
      currentTime = at('16:00');

      const { trips } = await expectOk(call('get', '/tte/trips', tte));

      expect(trips.find(({ id }) => id === trip.tripId)).toMatchObject({
        position: null,
        timetable: {
          phase: 'BETWEEN',
          station: 'CGP',
          next: 'FNN',
          time: at('16:20').toISOString(),
        },
      });
      await expectRefused(take(bookingId), 'NOT_ON_TRAIN');
      expect(await prisma.smsLog.count()).toBe(0);
    });

    it('3 hours after the planned end, the train is not in the list any more', async () => {
      currentTime = at('23:45');

      const { trips } = await expectOk(call('get', '/tte/trips', tte));

      expect(trips.map(({ id }) => id)).not.toContain(trip.tripId);
    });

    it('a cancelled train cannot move', async () => {
      currentTime = at('15:00');
      const change = (cancelledAt, cancelReason) =>
        prisma.trip.update({
          where: { id: trip.tripId },
          data: { cancelledAt, cancelReason },
        });
      await change(NOON, 'Flood');

      const answer = await arrive(START);
      await change(null, null);

      expect(answer.status).toBe(404);
    });
  });

  describe('the message about a free seat', () => {
    it('comes only when a seat is free up to the destination, once for each station', async () => {
      const id = await buyStanding(rahim);
      await sellStanding();
      await driveTo(START);
      await services.emailOutboxService.sendDue();
      expect(await prisma.smsLog.count()).toBe(0);

      await driveNext(FENI);
      mails.length = 0;
      await services.emailOutboxService.sendDue();
      await services.emailOutboxService.sendDue();

      const offers = mails.filter(({ subject }) =>
        /seat is free/.test(subject),
      );
      expect(offers).toHaveLength(1);
      expect(offers[0].text).toContain('KA-1');
      expect(offers[0].text).toContain(`/bookings/${id}/upgrade`);
      // Salma has no account: only the SMS, without a link.
      const sms = await prisma.smsLog.findMany({ orderBy: { id: 'asc' } });
      expect(sms.map(({ phone }) => phone)).toEqual([rahim.phone, SALMA.phone]);
      expect(sms[0].text).toContain(`/bookings/${id}/upgrade`);
      expect(sms[1].text).toContain('Ask the TTE');
      expect(sms[1].text).not.toContain('http');

      // The seat is still free at the next station, so there is one more.
      await driveNext(GUNABATI);
      await services.emailOutboxService.sendDue();
      expect(
        mails.filter(({ subject }) => /seat is free/.test(subject)),
      ).toHaveLength(2);
    });

    it('is not sent when the seat is gone before the email goes out', async () => {
      await buyStanding(rahim);
      const other = await buyStanding(karim);
      await driveTo(FENI);
      await expectOk(sellOnBoard(other), 201);
      await services.emailOutboxService.sendDue();

      expect(
        mails.filter(
          ({ to, subject }) =>
            to === rahim.email && /seat is free/.test(subject),
        ),
      ).toEqual([]);
    });

    it('does not go to people who are not on the train yet, or not any more', async () => {
      await buyStanding(rahim, { from: 'LKS' });
      await buyStanding(karim, { to: 'FNN' });
      await driveTo(FENI);

      expect(await prisma.smsLog.count()).toBe(0);
    });
  });

  async function driveNext(stop) {
    currentTime = at(stop.time);
    await expectOk(arrive(stop));
  }

  describe('paying online', () => {
    it('changes the same ticket: seat, price, PNR and standing place', async () => {
      const id = await buyStanding(rahim);
      const before = await readBooking(id);
      expect(before.canUpgrade).toBe(false);
      expect(await readOffer(id)).toMatchObject({ state: 'NOT_STARTED' });
      await driveTo(START);
      expect(await readOffer(id)).toMatchObject({ state: 'NO_SEAT' });
      await driveNext(FENI);
      expect((await readBooking(id)).canUpgrade).toBe(true);
      expect(await readOffer(id)).toMatchObject({
        state: 'OPEN',
        seat: 'KA-1',
        seatFrom: 'FNN',
        pricePaisa: UPGRADE_PRICE,
      });

      await expectOk(take(id), 201);
      expect(await readOffer(id)).toMatchObject({
        state: 'HELD',
        remainingMs: 5 * MINUTE,
        payRemainingMs: 4 * MINUTE,
      });
      await pay(`/bookings/${id}/upgrade`, rahim);

      const after = await readBooking(id);
      expect(await readOffer(id)).toMatchObject({
        state: 'DONE',
        place: 'KA-1',
      });
      expect(after).toMatchObject({
        pnr: before.pnr,
        isStanding: false,
        canUpgrade: false,
        upgradePaisa: UPGRADE_PRICE,
        totalPaisa: before.totalPaisa + UPGRADE_PRICE,
        seats: [{ label: 'KA-1' }],
      });
      // Only the first part of the route is still used for standing.
      expect(await countPlaces()).toBe('100000000');
      // Still one ticket for this day.
      const counts = await prisma.dailyTicketCount.findMany({
        where: { nid: { contains: rahim.nid } },
      });
      expect(counts.map(({ count }) => count)).toEqual([1]);
      await services.emailOutboxService.sendDue();
      expect(mails.at(-1)).toMatchObject({
        to: rahim.email,
        subject: expect.stringMatching(/You have a seat now/),
      });
    });

    it('a seat that somebody has from a later station on is only for short journeys', async () => {
      await buySeat(asha, 1, { from: 'GNB' });
      const long = await buyStanding(rahim);
      const short = await buyStanding(karim, { to: 'GNB' });
      await driveTo(FENI);

      const { coach } = await expectOk(
        call(
          'get',
          `/tte/trips/${trip.tripId}/coaches/${trip.coaches[0].id}`,
          tte,
        ),
      );
      expect(coach.seats[0]).toMatchObject({ state: 'FREE', freeUntil: 'GNB' });
      // Only Karim gets a message.
      const sms = await prisma.smsLog.findMany();
      expect(sms.map(({ phone }) => phone)).toEqual([karim.phone]);
      await expectRefused(take(long), 'NO_FREE_SEAT');
      await expectOk(take(short, karim), 201);
    });

    it('two people and one seat: only one of them gets it', async () => {
      const ids = [await buyStanding(rahim), await buyStanding(karim)];
      await driveTo(FENI);

      const answers = await Promise.all([
        take(ids[0], rahim),
        take(ids[1], karim),
      ]);

      expect(codesOf(answers)).toEqual(['NO_FREE_SEAT', 'OK']);
      expect(await prisma.seatUpgrade.count()).toBe(1);
    });

    it('two clicks of one person hold only one seat', async () => {
      const id = await buyStanding(rahim);
      await driveTo(FENI);

      const answers = await Promise.all([take(id), take(id)]);

      expect(codesOf(answers)).toEqual(['OK', 'OK']);
      expect(await prisma.seatUpgrade.count()).toBe(1);
    });

    it('the seat of a hold is also closed for normal buyers', async () => {
      const id = await buyStanding(rahim);
      await driveTo(FENI);
      await expectOk(take(id), 201);
      const { coach } = await expectOk(
        call(
          'get',
          `/tte/trips/${trip.tripId}/coaches/${trip.coaches[0].id}`,
          tte,
        ),
      );

      expect(coach.seats[0]).toEqual({
        seatNumber: 1,
        label: 'KA-1',
        state: 'IN_PROGRESS',
      });
      expect(
        await prisma.seatReservation.count({
          where: { coachId: trip.coaches[0].id, seatNumber: 1 },
        }),
      ).toBe(9);
    });

    it('without a payment, the seat is free for others after 5 minutes', async () => {
      const id = await buyStanding(rahim);
      const other = await buyStanding(karim);
      await driveTo(FENI);
      await expectOk(take(id), 201);
      passMinutes(4);
      await expectRefused(take(other, karim), 'NO_FREE_SEAT');
      passMinutes(1);

      await createJobs({ ...services, prisma, now: () => currentTime })
        .find(({ name }) => /seat changes/.test(name))
        .run();

      expect((await readBooking(id)).isStanding).toBe(true);
      expect(await readOffer(id)).toMatchObject({ state: 'WAIT' });
      await expectRefused(take(id), 'MUST_WAIT');
      await expectOk(take(other, karim), 201);
    });

    it('the passenger can give the seat back', async () => {
      const id = await buyStanding(rahim);
      const other = await buyStanding(karim);
      await driveTo(FENI);
      await expectOk(take(id), 201);

      await expectOk(call('post', `/bookings/${id}/upgrade/release`));

      await expectOk(take(other, karim), 201);
      await expectRefused(
        call('post', `/bookings/${id}/upgrade/release`),
        'HOLD_OVER',
      );
    });

    it('late money gets the same seat when it is still free', async () => {
      const id = await buyStanding(rahim);
      await driveTo(FENI);
      await expectOk(take(id), 201);
      const tranId = await startPayment(`/bookings/${id}/upgrade`, rahim);
      passMinutes(6);
      await services.seatUpgradeService.expireOverdue();
      await payLate(tranId);

      expect(await readPayments()).toEqual([{ status: 'PAID', refund: null }]);
      expect((await readBooking(id)).seats[0].label).toBe('KA-1');
    });

    it('late money goes back when somebody else has the seat', async () => {
      const id = await buyStanding(rahim);
      const other = await buyStanding(karim);
      await driveTo(FENI);
      await expectOk(take(id), 201);
      const tranId = await startPayment(`/bookings/${id}/upgrade`, rahim);
      passMinutes(6);
      await services.seatUpgradeService.expireOverdue();
      await expectOk(sellOnBoard(other), 201);
      await payLate(tranId);

      expect(await readPayments()).toEqual([
        { status: 'REFUNDED', refund: { reason: 'LATE_PAYMENT_NO_SEAT' } },
        { status: 'PAID', refund: null },
      ]);
      expect(await readBooking(id)).toMatchObject({
        status: 'CONFIRMED',
        isStanding: true,
        upgradePaisa: 0,
      });
      expect((await readOffer(id)).refunds).toMatchObject([
        { amountPaisa: UPGRADE_PRICE, status: 'PENDING' },
      ]);

      // The email about the refund has the right amount.
      passMinutes(30);
      await services.refundService.payDue();
      await services.emailOutboxService.sendDue();
      expect(mails.at(-1).subject).toBe('Your refund is paid: BDT 50');
    });

    /** The test company does not take money after the closing time, a real one could. */
    async function payLate(tranId) {
      await prisma.payment.update({
        where: { tranId },
        data: { status: 'PENDING' },
      });
      const realTime = currentTime;
      currentTime = new Date(realTime.getTime() - 3 * MINUTE);
      const answer = click(tranId);
      await answer;
      currentTime = realTime;
      await services.paymentService.settle(tranId);
    }

    it('only the owner can see and take it, and only with a standing ticket', async () => {
      const id = await buyStanding(rahim);
      await driveTo(FENI);
      const { id: seatTicket } = await prisma.booking.findFirstOrThrow({
        where: { userId: omar.id },
      });

      await expectRefused(take(id, karim), 'NOT_FOUND', 404);
      await expectRefused(
        call('get', `/bookings/${id}/upgrade`, karim),
        'NOT_FOUND',
        404,
      );
      await expectRefused(take(seatTicket, omar), 'HAS_SEAT');
    });

    it('is not possible in an XTRA coach', async () => {
      const id = await buyStanding(rahim);
      const { planId } = await prisma.coach.findFirstOrThrow({
        where: { id: trip.coaches[0].id },
      });
      expect(planId).toBeNull();
      const plan = await prisma.extraCoachPlan.create({
        data: await extraPlan(),
      });
      const xtra = await prisma.coach.create({
        data: {
          tripId: trip.tripId,
          classCode: 'SHOVAN',
          code: 'XTRA-KA',
          position: 90,
          seatCount: 60,
          planId: plan.id,
        },
      });
      await driveTo(START);
      const offer = await readOffer(id);
      await prisma.coach.delete({ where: { id: xtra.id } });
      await prisma.extraCoachPlan.delete({ where: { id: plan.id } });

      expect(offer.state).toBe('NO_SEAT');
    });
  });

  async function extraPlan() {
    const { trainId } = await prisma.trip.findUniqueOrThrow({
      where: { id: trip.tripId },
    });
    const day = new Date(`${TOMORROW}T00:00:00Z`);

    return {
      trainId,
      classCode: 'SHOVAN',
      firstDate: day,
      lastDate: day,
      coachCount: 1,
      createdAt: NOON,
    };
  }

  describe('paying the TTE', () => {
    it('gives the seat, and counts the cash of this TTE today', async () => {
      const id = await sellStanding();
      await driveTo(FENI);
      expect((await readTrip()).standing).toEqual([
        {
          bookingId: id,
          passenger: {
            name: SALMA.name,
            nid: '*********5555',
            phone: '*******5678',
          },
          place: 'Standing, coach KA',
          from: 'CGP',
          to: 'DAC',
          isPaying: false,
          freeSeat: 'KA-1',
        },
      ]);

      const { upgrade } = await expectOk(sellOnBoard(id), 201);

      expect(upgrade).toEqual({ seat: 'KA-1', pricePaisa: UPGRADE_PRICE });
      expect((await readTrip()).standing).toEqual([]);
      const readCash = async (user) =>
        (await expectOk(call('get', '/tte/cash', user))).cashPaisa;
      expect(await readCash(tte)).toBe(UPGRADE_PRICE);
      expect(await readCash(secondTte)).toBe(0);
      await expectRefused(sellOnBoard(id), 'HAS_SEAT');
      // The refund page of the counter still knows the price of the ticket only.
      expect(await prisma.payment.count({ where: { status: 'PAID' } })).toBe(4);
    });

    it('is refused while the passenger pays online', async () => {
      const id = await buyStanding(rahim);
      await driveTo(FENI);
      await expectOk(take(id), 201);

      expect((await readTrip()).standing[0]).toMatchObject({
        isPaying: true,
        freeSeat: null,
      });
      await expectRefused(sellOnBoard(id), 'PAYING_ONLINE');
    });

    it('online and cash at the same moment: only one way works', async () => {
      const id = await buyStanding(rahim);
      await driveTo(FENI);

      const answers = await Promise.all([take(id), sellOnBoard(id)]);

      expect([
        ['HAS_SEAT', 'OK'],
        ['OK', 'PAYING_ONLINE'],
      ]).toContainEqual(codesOf(answers));
      expect(await prisma.seatUpgrade.count()).toBe(1);
    });

    it('two passengers pay at the same moment for the last seat: one gets it', async () => {
      const ids = [await buyStanding(rahim), await sellStanding()];
      await driveTo(FENI);

      const answers = await Promise.all(ids.map(sellOnBoard));

      expect(codesOf(answers)).toEqual(['NO_FREE_SEAT', 'OK']);
      expect((await readPayments()).length).toBe(1);
    });

    it('only for a passenger who is on this train now', async () => {
      const id = await buyStanding(rahim, { from: 'LKS' });
      await driveTo(FENI);
      const other = await findCoaches(prisma, 701, TOMORROW, 'SHOVAN');

      await expectRefused(sellOnBoard(id), 'NOT_ON_TRAIN');
      await expectRefused(
        call('post', `/tte/trips/${other.tripId}/upgrades`, tte).send({
          bookingId: id,
        }),
        'NOT_FOUND',
        404,
      );
    });
  });

  describe('the passengers', () => {
    it('are shown seat by seat, with hidden NID and phone', async () => {
      const path = `/tte/trips/${trip.tripId}/coaches/${trip.coaches[0].id}`;
      await driveTo(START);

      const { coach } = await expectOk(call('get', path, tte));

      expect(coach.seats).toEqual([
        {
          seatNumber: 1,
          label: 'KA-1',
          state: 'TAKEN',
          passenger: {
            name: 'Test Passenger',
            nid: `******${nila.nid.slice(-4)}`,
            phone: `*******${nila.phone.slice(-4)}`,
          },
          from: 'CGP',
          to: 'FNN',
        },
        expect.objectContaining({ label: 'KA-2', state: 'TAKEN', to: 'DAC' }),
      ]);

      await driveNext(FENI);
      const { coach: later } = await expectOk(call('get', path, tte));
      expect(later.seats[0]).toEqual({
        seatNumber: 1,
        label: 'KA-1',
        state: 'FREE',
        freeUntil: null,
      });
    });

    it('are found by PNR, only on this train', async () => {
      const id = await buyStanding(rahim);
      const { pnr } = await readBooking(id);
      await driveTo(START);
      const find = (tripId) =>
        call('post', `/tte/trips/${tripId}/tickets/find`, tte).send({ pnr });

      const { ticket } = await expectOk(find(trip.tripId));

      expect(ticket).toMatchObject({
        pnr,
        isValid: true,
        isOnTrain: true,
        isStanding: true,
        places: ['Standing, coach KA'],
      });
      expect(JSON.stringify(ticket)).not.toContain(rahim.nid);
      const other = await findCoaches(prisma, 701, TOMORROW, 'SHOVAN');
      await expectRefused(find(other.tripId), 'NOT_FOUND', 404);
    });
  });
});
