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
/**
 * Train 703 by its timetable: it leaves CGP at 15:00, is in FNN at 16:20, in GNB at
 * 16:36, and in DAC at 20:45.
 */
const BEFORE_START = '14:59';
const ON_THE_WAY_TO_FENI = '16:00';
const ON_THE_WAY_TO_GUNABATI = '16:30';

/**
 * The train of these tests has one SHOVAN coach with only 2 seats. Nila sits on
 * seat 1 up to FNN. Omar sits on seat 2 up to the end. So one seat is free from FNN on.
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

  /** Only the clock moves the train. */
  const setTime = (time) => {
    currentTime = at(time);
  };
  const take = (id, user = rahim) =>
    call('post', `/bookings/${id}/upgrade`, user);
  const readOffer = async (id, user = rahim) =>
    (await expectOk(call('get', `/bookings/${id}/upgrade`, user))).upgrade;
  const readBooking = async (id, user = rahim) =>
    (await expectOk(call('get', `/bookings/${id}`, user))).booking;
  const sellOnBoard = (bookingId, seatNumber = 1) =>
    call('post', `/tte/trips/${trip.tripId}/upgrades`, tte).send({
      bookingId,
      coachId: trip.coaches[0].id,
      seatNumber,
    });
  const find = (search, tripId = trip.tripId) =>
    call('post', `/tte/trips/${tripId}/tickets/find`, tte).send(search);
  const listFreeSeats = (bookingId, tripId = trip.tripId) =>
    call('get', `/tte/trips/${tripId}/standing/${bookingId}/seats`, tte);
  const readCoach = async () =>
    (
      await expectOk(
        call(
          'get',
          `/tte/trips/${trip.tripId}/coaches/${trip.coaches[0].id}`,
          tte,
        ),
      )
    ).coach;
  const isListed = async () =>
    (await expectOk(call('get', '/tte/trips', tte))).trips.some(
      ({ id }) => id === trip.tripId,
    );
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
      ['get', '/tte/trips/1/standing/1/seats'],
      ['post', '/tte/trips/1/tickets/find'],
      ['post', '/tte/trips/1/upgrades'],
    ])('%s %s is only for a TTE', async (method, path) => {
      const guest = await request(app)[method](`/api${path}`);

      expect(guest.status).toBe(401);
      await expectRefused(call(method, path, rahim), 'FORBIDDEN', 403);
      await expectRefused(call(method, path, staff), 'FORBIDDEN', 403);
    });
  });

  describe('where the train is', () => {
    it.each([
      ['14:59', false],
      ['15:00', true],
      ['20:44', true],
      ['20:45', false],
    ])('the list has only running trains: %s is %s', async (time, listed) => {
      setTime(time);

      expect(await isListed()).toBe(listed);
    });

    it('comes from the timetable alone, also while the page is open', async () => {
      setTime(ON_THE_WAY_TO_FENI);
      expect((await readTrip()).position).toEqual({
        phase: 'RUNNING',
        current: 'CGP',
        next: 'FNN',
        isAtStop: false,
        changesAt: at('16:20').toISOString(),
        seatsFrom: 'FNN',
      });

      setTime(ON_THE_WAY_TO_GUNABATI);
      expect((await readTrip()).position).toMatchObject({
        current: 'FNN',
        next: 'GNB',
        seatsFrom: 'GNB',
      });
    });

    it.each([
      ['before the start', '14:59', 409],
      ['on the way', '15:00', 200],
      ['after the end', '20:45', 409],
    ])('the TTE sees passengers only %s', async (_, time, status) => {
      setTime(time);
      const coach = `/tte/trips/${trip.tripId}/coaches/${trip.coaches[0].id}`;

      for (const answer of [
        await call('get', coach, tte),
        await find({ nid: omar.nid }),
      ]) {
        expect(answer.status).toBe(status);
        expect(JSON.stringify(answer.body).includes(omar.name)).toBe(
          status === 200,
        );
      }
    });

    it('a cancelled train is not there', async () => {
      setTime('15:00');
      const change = (cancelledAt, cancelReason) =>
        prisma.trip.update({
          where: { id: trip.tripId },
          data: { cancelledAt, cancelReason },
        });
      await change(NOON, 'Flood');

      const listed = await isListed();
      const answer = await call('get', `/tte/trips/${trip.tripId}`, tte);
      await change(null, null);

      expect(listed).toBe(false);
      expect(answer.status).toBe(404);
    });
  });

  describe('paying online', () => {
    it('changes the same ticket: seat, price, PNR and standing place', async () => {
      const id = await buyStanding(rahim);
      const before = await readBooking(id);
      setTime(BEFORE_START);
      expect((await readBooking(id)).canUpgrade).toBe(false);
      expect(await readOffer(id)).toMatchObject({ state: 'NOT_STARTED' });
      await expectRefused(take(id), 'NOT_ON_TRAIN');
      // Nila still sits on seat 1, but she gets off at the next stop.
      setTime(ON_THE_WAY_TO_FENI);
      expect((await readBooking(id)).canUpgrade).toBe(true);
      expect(await readOffer(id)).toMatchObject({
        state: 'OPEN',
        seat: 'KA-1',
        seatFrom: 'FNN',
        pricePaisa: UPGRADE_PRICE,
      });
      expect(await prisma.smsLog.count()).toBe(0);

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
        text: expect.stringMatching(/from Feni to Dhaka/),
      });
      const sms = await prisma.smsLog.findMany();
      expect(sms).toEqual([
        expect.objectContaining({
          userId: rahim.id,
          phone: rahim.phone,
          text: expect.stringMatching(/seat KA-1 on .* from Feni to Dhaka/),
        }),
      ]);
    });

    it('two equal messages of the payment company send one SMS', async () => {
      const id = await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);
      await expectOk(take(id), 201);
      const tranId = await startPayment(`/bookings/${id}/upgrade`, rahim);

      // At the same moment, so both see a payment that is still open.
      await Promise.all([click(tranId), click(tranId), click(tranId)]);

      expect(await prisma.smsLog.count()).toBe(1);
    });

    it('is not possible on the last part of the journey', async () => {
      const id = await buyStanding(rahim, { to: 'FNN' });
      setTime(ON_THE_WAY_TO_FENI);

      expect(await readOffer(id)).toMatchObject({ state: 'LAST_PART' });
      await expectRefused(take(id), 'NOT_ON_TRAIN');
      expect(await expectOk(listFreeSeats(id))).toEqual({ seats: [] });
      setTime('16:20');
      expect(await readOffer(id)).toMatchObject({ state: 'OVER' });
    });

    it('a seat that somebody has from a later station on is only for short journeys', async () => {
      await buySeat(asha, 1, { from: 'GNB' });
      const long = await buyStanding(rahim);
      const short = await buyStanding(karim, { to: 'GNB' });
      setTime(ON_THE_WAY_TO_FENI);

      expect((await readCoach()).seats[0].free).toEqual({
        from: 'FNN',
        until: 'GNB',
      });
      expect(await readOffer(long)).toMatchObject({ state: 'NO_SEAT' });
      await expectRefused(take(long), 'NO_FREE_SEAT');
      await expectOk(take(short, karim), 201);
    });

    it('two people and one seat: only one of them gets it', async () => {
      const ids = [await buyStanding(rahim), await buyStanding(karim)];
      setTime(ON_THE_WAY_TO_FENI);

      const answers = await Promise.all([
        take(ids[0], rahim),
        take(ids[1], karim),
      ]);

      expect(codesOf(answers)).toEqual(['NO_FREE_SEAT', 'OK']);
      expect(await prisma.seatUpgrade.count()).toBe(1);
    });

    it('two clicks of one person hold only one seat', async () => {
      const id = await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);

      const answers = await Promise.all([take(id), take(id)]);

      expect(codesOf(answers)).toEqual(['OK', 'OK']);
      expect(await prisma.seatUpgrade.count()).toBe(1);
    });

    it('the seat of a hold is also closed for normal buyers', async () => {
      const id = await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);
      await expectOk(take(id), 201);
      // Nila still sits there, so the TTE sees her, and that it is not free later.
      expect((await readCoach()).seats[0]).toMatchObject({
        state: 'TAKEN',
        free: null,
      });
      setTime('16:20');
      expect((await readCoach()).seats[0].state).toBe('IN_PROGRESS');
      expect(
        await prisma.seatReservation.count({
          where: { coachId: trip.coaches[0].id, seatNumber: 1 },
        }),
      ).toBe(9);
    });

    it('without a payment, the seat is free for others after 5 minutes', async () => {
      const id = await buyStanding(rahim);
      const other = await buyStanding(karim);
      setTime(ON_THE_WAY_TO_FENI);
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
      setTime(ON_THE_WAY_TO_FENI);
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
      setTime(ON_THE_WAY_TO_FENI);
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
      setTime(ON_THE_WAY_TO_FENI);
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
      setTime(ON_THE_WAY_TO_FENI);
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
      setTime(ON_THE_WAY_TO_FENI);
      const { seats } = await expectOk(listFreeSeats(id));
      await prisma.coach.delete({ where: { id: xtra.id } });
      await prisma.extraCoachPlan.delete({ where: { id: plan.id } });

      expect(seats.map(({ label }) => label)).toEqual(['KA-1']);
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

  describe('the message that a seat is free (R8.6)', () => {
    const tell = () => services.seatNoticeService.tellStanding();
    const readSms = () =>
      prisma.smsLog.findMany({
        orderBy: { id: 'asc' },
        select: { userId: true, phone: true, text: true },
      });
    const seatMails = () =>
      mails.filter(({ subject }) => subject.startsWith('A seat is free'));
    const sendEmails = () => services.emailOutboxService.sendDue();

    it('comes once for each journey, as email and SMS, when the train has left', async () => {
      const id = await buyStanding(rahim);
      setTime(BEFORE_START);
      await tell();
      expect(await readSms()).toEqual([]);

      setTime('15:00');
      await tell();
      await tell();
      await sendEmails();

      expect(await readSms()).toEqual([
        {
          userId: rahim.id,
          phone: rahim.phone,
          text: expect.stringMatching(
            /^eTrainTicket: A seat is free on .* \(703\) from Feni to Dhaka, .*My bookings.*TTE/,
          ),
        },
      ]);
      expect(seatMails()).toEqual([
        expect.objectContaining({
          to: rahim.email,
          text: expect.stringContaining(`/bookings/${id}/upgrade`),
        }),
      ]);
      expect(seatMails()[0].text).toContain('from Feni to Dhaka');

      for (const later of ['16:20', ON_THE_WAY_TO_GUNABATI, '18:00']) {
        setTime(later);
        await tell();
        await sendEmails();
      }
      expect(await readSms()).toHaveLength(1);
      expect(seatMails()).toHaveLength(1);
    });

    it('waits while the train stands in a station', async () => {
      await buyStanding(rahim);
      setTime('16:20');
      await tell();
      expect(await readSms()).toEqual([]);

      setTime(ON_THE_WAY_TO_GUNABATI);
      await tell();

      expect((await readSms())[0].text).toMatch(/from Gunabati to Dhaka/);
    });

    it('comes only once when two servers run the job together', async () => {
      await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);

      await Promise.all([tell(), tell(), tell()]);
      await sendEmails();

      expect(await readSms()).toHaveLength(1);
      expect(seatMails()).toHaveLength(1);
    });

    it('is only an SMS for a customer of the counter, who can ask the TTE', async () => {
      await sellStanding();
      setTime(ON_THE_WAY_TO_FENI);

      await tell();

      const [sms, ...others] = await readSms();
      expect(others).toEqual([]);
      expect(sms).toMatchObject({ userId: null, phone: SALMA.phone });
      expect(sms.text).toContain('Ask the TTE');
      expect(sms.text).not.toContain('My bookings');
      expect(
        await prisma.emailOutbox.count({ where: { type: 'SEAT_FREE' } }),
      ).toBe(0);
    });

    it('does not come without a free seat, but as soon as there is one', async () => {
      await buySeat(asha, 1, { from: 'FNN' });
      await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);
      await tell();
      expect(await readSms()).toEqual([]);

      await prisma.seatReservation.deleteMany({
        where: { bookingSeat: { booking: { userId: asha.id } } },
      });
      await tell();

      expect(await readSms()).toHaveLength(1);
    });

    it('does not count the seats of an XTRA coach', async () => {
      await buySeat(asha, 1, { from: 'FNN' });
      await buyStanding(rahim);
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
      setTime(ON_THE_WAY_TO_FENI);
      await tell();
      const sms = await readSms();
      await prisma.coach.delete({ where: { id: xtra.id } });
      await prisma.extraCoachPlan.delete({ where: { id: plan.id } });

      expect(sms).toEqual([]);
    });

    it('does not come to somebody who gets off at the next stop, or is not on the train', async () => {
      await buyStanding(rahim, { to: 'FNN' });
      await buyStanding(karim, { from: 'GNB' });
      setTime(ON_THE_WAY_TO_FENI);

      await tell();

      expect(await readSms()).toEqual([]);
    });

    it('does not come while the passenger pays, or after the change', async () => {
      const id = await buyStanding(rahim);
      await prisma.coach.update({
        where: { id: trip.coaches[0].id },
        data: { seatCount: 3 },
      });
      setTime(ON_THE_WAY_TO_FENI);
      await expectOk(take(id), 201);
      await tell();
      const whilePaying = await readSms();
      await pay(`/bookings/${id}/upgrade`, rahim);
      setTime(ON_THE_WAY_TO_GUNABATI);
      await tell();
      const after = await readSms();
      await prisma.coach.update({
        where: { id: trip.coaches[0].id },
        data: { seatCount: 2 },
      });

      expect(whilePaying).toEqual([]);
      expect(after.map(({ text }) => text)).toEqual([
        expect.stringContaining('You have seat'),
      ]);
    });

    it('is not sent late: a waiting email stops when the train is further', async () => {
      await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);
      await tell();
      setTime(ON_THE_WAY_TO_GUNABATI);

      await sendEmails();

      expect(seatMails()).toEqual([]);
    });
  });

  describe('paying the TTE', () => {
    it('gives the seat, and counts the cash of this TTE today', async () => {
      const id = await sellStanding();
      setTime(ON_THE_WAY_TO_FENI);
      const [found] = (await expectOk(find({ nid: SALMA.nid }))).tickets;
      expect(found).toEqual({
        bookingId: id,
        passenger: {
          name: SALMA.name,
          nid: '*********5555',
          phone: '*******5678',
        },
        places: ['Standing, coach KA'],
        from: 'CGP',
        to: 'DAC',
        isValid: true,
        isOnTrain: true,
        canGetSeat: true,
        isPaying: false,
      });
      expect((await readTrip()).standing).toEqual([found]);
      expect(await expectOk(listFreeSeats(id))).toEqual({
        seats: [{ coachId: trip.coaches[0].id, seatNumber: 1, label: 'KA-1' }],
      });

      const { upgrade } = await expectOk(sellOnBoard(id), 201);

      expect(upgrade).toEqual({ seat: 'KA-1', pricePaisa: UPGRADE_PRICE });
      expect((await readTrip()).standing).toEqual([]);
      const readCash = async (user) =>
        (await expectOk(call('get', '/tte/cash', user))).cashPaisa;
      expect(await readCash(tte)).toBe(UPGRADE_PRICE);
      expect(await readCash(secondTte)).toBe(0);
      await expectRefused(sellOnBoard(id), 'HAS_SEAT');
      // Salma has no account, so she gets only the SMS.
      expect(await prisma.smsLog.findMany()).toEqual([
        expect.objectContaining({
          userId: null,
          phone: SALMA.phone,
          text: expect.stringContaining('seat KA-1'),
        }),
      ]);
      expect(await prisma.emailOutbox.count({ where: { bookingId: id } })).toBe(
        0,
      );
      // The refund page of the counter still knows the price of the ticket only.
      expect(await prisma.payment.count({ where: { status: 'PAID' } })).toBe(4);
    });

    it('keeps the seat when the SMS does not work', async () => {
      const id = await sellStanding();
      setTime(ON_THE_WAY_TO_FENI);
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      const sms = jest
        .spyOn(prisma.smsLog, 'create')
        .mockRejectedValue(new Error('no signal'));

      const answer = await sellOnBoard(id);
      const tried = sms.mock.calls.length;
      sms.mockRestore();
      log.mockRestore();

      expect(answer.status).toBe(201);
      expect(tried).toBe(1);
    });

    it('gives the seat that the TTE has chosen, or says that it is taken', async () => {
      const id = await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);

      // Omar has seat 2, and a seat 3 does not exist.
      await expectRefused(sellOnBoard(id, 2), 'NO_FREE_SEAT');
      await expectRefused(sellOnBoard(id, 3), 'NO_FREE_SEAT');
      await prisma.coach.update({
        where: { id: trip.coaches[0].id },
        data: { seatCount: 3 },
      });
      const { seats } = await expectOk(listFreeSeats(id));
      const { upgrade } = await expectOk(sellOnBoard(id, 3), 201);
      await prisma.coach.update({
        where: { id: trip.coaches[0].id },
        data: { seatCount: 2 },
      });

      expect(seats.map(({ label }) => label)).toEqual(['KA-1', 'KA-3']);
      expect(upgrade.seat).toBe('KA-3');
    });

    it('is refused while the passenger pays online', async () => {
      const id = await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);
      await expectOk(take(id), 201);

      expect((await readTrip()).standing[0]).toMatchObject({
        isPaying: true,
      });
      await expectRefused(sellOnBoard(id), 'PAYING_ONLINE');
    });

    it('online and cash at the same moment: only one way works', async () => {
      const id = await buyStanding(rahim);
      setTime(ON_THE_WAY_TO_FENI);

      const answers = await Promise.all([take(id), sellOnBoard(id)]);

      expect([
        ['HAS_SEAT', 'OK'],
        ['OK', 'PAYING_ONLINE'],
      ]).toContainEqual(codesOf(answers));
      expect(await prisma.seatUpgrade.count()).toBe(1);
    });

    it('two passengers pay at the same moment for the last seat: one gets it', async () => {
      const ids = [await buyStanding(rahim), await sellStanding()];
      setTime(ON_THE_WAY_TO_FENI);

      const answers = await Promise.all(ids.map((id) => sellOnBoard(id)));

      expect(codesOf(answers)).toEqual(['NO_FREE_SEAT', 'OK']);
      expect((await readPayments()).length).toBe(1);
    });

    it('only for a passenger who is on this train now', async () => {
      const id = await buyStanding(rahim, { from: 'LKS' });
      setTime(ON_THE_WAY_TO_FENI);
      const other = await findCoaches(prisma, 701, TOMORROW, 'SHOVAN');

      await expectRefused(sellOnBoard(id), 'NOT_ON_TRAIN');
      await expectRefused(
        call('post', `/tte/trips/${other.tripId}/upgrades`, tte).send({
          bookingId: id,
          coachId: trip.coaches[0].id,
          seatNumber: 1,
        }),
        'NOT_FOUND',
        404,
      );
      await expectRefused(listFreeSeats(id, other.tripId), 'NOT_FOUND', 404);
    });
  });

  describe('the passengers', () => {
    it('are shown seat by seat, with hidden NID and phone', async () => {
      setTime(ON_THE_WAY_TO_FENI);

      expect((await readCoach()).seats).toEqual([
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
          // Nila gets off at the next stop.
          free: { from: 'FNN', until: null },
        },
        expect.objectContaining({
          label: 'KA-2',
          state: 'TAKEN',
          to: 'DAC',
          free: null,
        }),
      ]);

      setTime(ON_THE_WAY_TO_GUNABATI);
      expect((await readCoach()).seats[0]).toEqual({
        seatNumber: 1,
        label: 'KA-1',
        state: 'EMPTY',
        free: { from: 'GNB', until: null },
      });
    });

    it('are found by PNR, only on this train', async () => {
      const id = await buyStanding(rahim);
      const { pnr } = await readBooking(id);
      setTime('15:00');

      const { tickets } = await expectOk(find({ pnr }));

      expect(tickets).toEqual([
        expect.objectContaining({
          bookingId: id,
          isOnTrain: true,
          places: ['Standing, coach KA'],
        }),
      ]);
      expect(JSON.stringify(tickets)).not.toContain(rahim.nid);
      // Another train that runs now too.
      const other = await findCoaches(prisma, 802, TOMORROW, 'SHOVAN');
      await expectRefused(find({ pnr }, other.tripId), 'NOT_FOUND', 404);
    });

    it('are found by NID, with and without the year of birth', async () => {
      await sellStanding();
      setTime('15:00');

      const { tickets } = await expectOk(find({ nid: `1990${SALMA.nid}` }));

      expect(tickets.map(({ passenger }) => passenger.name)).toEqual([
        SALMA.name,
      ]);
      // The last 10 digits alone are the number of another person.
      await expectRefused(
        find({ nid: SALMA.nid.slice(-10) }),
        'NOT_FOUND',
        404,
      );
    });

    it.each([[{}], [{ nid: '123' }], [{ pnr: 'K7M2XW9QTB', nid: SALMA.nid }]])(
      'a wrong search is refused: %j',
      async (search) => {
        expect((await find(search)).status).toBe(400);
      },
    );
  });
});
