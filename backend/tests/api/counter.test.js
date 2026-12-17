const request = require('supertest');

const {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  markAsPaid,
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
const DAY = 24 * 60 * MINUTE;
/** 283 km x 1.35 = 382.05 -> 383 taka. Online: + 20. */
const PRICE = 38_300;
const ONLINE_PRICE = 40_300;
/** Train 703 leaves 27 hours after NOON: 25% stays, 75% goes back. */
const REFUND = 28_725;
/** A customer without an account. */
const SALMA = {
  name: 'Salma Khatun',
  phone: '01912345678',
  nid: '5555555555555',
};

describe('ticket counter (R1.8, R1.9, R22.8)', () => {
  let prisma;
  let app;
  let services;
  let currentTime;
  let staff;
  let otherStaff;
  let rahim;
  let roles;
  let trip;

  const call = (method, path, user = staff) => {
    const sent = request(app)[method](`/api${path}`);
    return user
      ? sent.set('Authorization', bearer(user.id, currentTime))
      : sent;
  };
  const toSeats = (numbers, coachId = trip.coaches[0].id) =>
    numbers.map((seatNumber) => ({ coachId, seatNumber }));
  const toChoice = (numbers) => ({
    tripId: trip.tripId,
    from: 'CGP',
    to: 'DAC',
    class: 'SHOVAN',
    seats: toSeats(numbers),
  });
  const sell = (numbers = [1], change = {}, user = staff) =>
    call('post', '/counter/sales', user).send({
      ...toChoice(numbers),
      ...SALMA,
      ...change,
    });
  const hold = (numbers, user = rahim) =>
    call('post', '/bookings', user).send(toChoice(numbers));

  async function expectOk(sent, status = 200) {
    const response = await sent;
    expect({ status: response.status, error: response.body.error }).toEqual({
      status,
    });
    return response.body;
  }
  const sellTicket = async (...args) =>
    (await expectOk(sell(...args), 201)).booking;
  const expectRefused = async (sent, status, code) => {
    const { status: real, body } = await sent;
    expect({ status: real, code: body.error?.code }).toEqual({ status, code });
    return body.error;
  };

  const work = (action, { pnr }, change = {}, user = staff) =>
    call('post', `/counter/tickets/${action}`, user).send({
      pnr,
      nid: SALMA.nid,
      ...change,
    });
  const cancel = (ticket, change, user) =>
    work('cancel', ticket, { refundPaisa: REFUND, ...change }, user);
  const readCount = async (nid = SALMA.nid) =>
    (await prisma.dailyTicketCount.findFirst({ where: { nid } }))?.count ?? 0;
  const codesOf = (answers) =>
    answers.map(({ body }) => body.error?.code ?? 'OK').sort();

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim] = await insertPassengers(prisma, 1);
    staff = await insertUser(prisma, {
      ...PEOPLE.KARIM,
      role: 'COUNTER_STAFF',
    });
    otherStaff = await insertUser(prisma, {
      ...PEOPLE.RAHIM,
      role: 'COUNTER_STAFF',
    });
    roles = { USER: rahim };
    for (const [index, role] of ['ORGANIZER', 'TTE', 'ADMIN'].entries()) {
      roles[role] = await insertUser(prisma, {
        name: 'Test Staff',
        email: `staff${index}@example.com`,
        phone: `0180000000${index}`,
        nid: `600000000${index}`,
        role,
      });
    }
    trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
  });

  beforeEach(async () => {
    currentTime = NOON;
    await clearBookings(prisma);
    await prisma.smsLog.deleteMany();
    await prisma.trip.updateMany({
      data: { cancelledAt: null, cancelReason: null, specialOccasion: false },
    });
    ({ app, services } = createTestApp({ prisma, now: () => currentTime }));
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('who may open it', () => {
    const PATHS = [
      ['get', '/counter/trips'],
      ['get', '/counter/trips/1/seat-map'],
      ['get', '/counter/sales'],
      ['get', '/counter/sales/1'],
      ['post', '/counter/sales'],
      ['post', '/counter/tickets/find'],
      ['post', '/counter/tickets/cancel'],
      ['post', '/counter/tickets/pay-refund'],
    ];

    it.each(PATHS)('%s %s is only for counter staff', async (method, path) => {
      await expectRefused(call(method, path, null), 401, 'NOT_LOGGED_IN');
      for (const user of Object.values(roles)) {
        await expectRefused(call(method, path, user), 403, 'FORBIDDEN');
      }
    });
  });

  describe('selling (R1.9)', () => {
    it('shows prices without the 20 taka of the website', async () => {
      const query = `from=CGP&to=DAC&date=${TOMORROW}`;
      const priceIn = ({ trips }) =>
        trips
          .find(({ train }) => train.number === 703)
          .classes.find(({ code }) => code === 'SHOVAN').farePaisa;

      expect(
        priceIn(await expectOk(call('get', `/counter/trips?${query}`))),
      ).toBe(PRICE);
      expect(
        priceIn(await expectOk(call('get', `/trips?${query}`, rahim))),
      ).toBe(ONLINE_PRICE);
      const { seatMap } = await expectOk(
        call(
          'get',
          `/counter/trips/${trip.tripId}/seat-map?from=CGP&to=DAC&class=SHOVAN`,
        ),
      );
      expect(seatMap).toMatchObject({ ticketsLeftToday: 4, waitMs: 0 });
      expect(
        seatMap.classes.find(({ code }) => code === 'SHOVAN').farePaisa,
      ).toBe(PRICE);
    });

    it('gives a paid ticket at once, without an account', async () => {
      const ticket = await sellTicket([1, 2]);

      expect(ticket).toMatchObject({
        status: 'CONFIRMED',
        pnr: expect.stringMatching(/^[2-9A-HJ-NP-Z]{10}$/),
        totalPaisa: 2 * PRICE,
        seats: [{ label: 'KA-1' }, { label: 'KA-2' }],
        passenger: {
          name: 'Salma Khatun',
          nid: '*********5555',
          phone: '*******5678',
        },
      });
      const saved = await prisma.booking.findUnique({
        where: { id: ticket.id },
        include: { payments: true, emails: true },
      });
      expect(saved).toMatchObject({
        channel: 'COUNTER',
        userId: null,
        soldById: staff.id,
        payments: [
          { provider: 'CASH', status: 'PAID', amountPaisa: 2 * PRICE },
        ],
        emails: [],
      });
      expect(await readCount()).toBe(2);
    });

    it('the ticket is real for everybody who checks it', async () => {
      const { pnr } = await sellTicket();

      const { result, ticket } = await expectOk(
        call('get', `/tickets/${pnr}`, rahim),
      );

      expect(result).toBe('VALID');
      expect(ticket.passenger.name).toBe('Salma Khatun');
    });

    it('the ticket is not in "My bookings", also with the same NID', async () => {
      const ticket = await sellTicket([1], { nid: rahim.nid });

      const list = await expectOk(call('get', '/bookings', rahim));
      expect(list).toMatchObject({ upcoming: [], ticketsLeftToday: 3 });
      // So nobody can cancel it online (R22.8).
      await expectRefused(
        call('post', `/bookings/${ticket.id}/cancel/code`, rahim),
        404,
        'NOT_FOUND',
      );
    });

    it.each([
      ['name', { name: '' }],
      ['name', { name: 'https://example.com/' }],
      ['phone', { phone: '123' }],
      ['nid', { nid: '12345' }],
      ['nid', { nid: undefined }],
      ['seats', { seats: [] }],
      ['to', { to: 'CGP' }],
      ['pricePaisa', { pricePaisa: 1 }],
    ])('refuses a wrong %s', async (field, change) => {
      const { details } = await expectRefused(
        sell([1], change),
        400,
        'INVALID_INPUT',
      );

      expect(Object.keys(details)).toEqual([field]);
    });

    it('refuses a seat that does not exist', async () => {
      await expectRefused(sell([57]), 400, 'INVALID_INPUT');
    });

    it('refuses a seat that somebody holds online, and saves nothing', async () => {
      await expectOk(hold([1]), 201);

      await expectRefused(sell([1, 2]), 409, 'SEAT_TAKEN');
      expect(await readCount()).toBe(0);
    });

    it('sells until the train leaves the station of the customer', async () => {
      const departure = new Date(`${TOMORROW}T09:00:00Z`);
      currentTime = new Date(departure.getTime() - MINUTE);
      await expectRefused(hold([1]), 409, 'SALE_CLOSED');
      await sellTicket([1]);

      currentTime = departure;
      await expectRefused(sell([2]), 409, 'SALE_CLOSED');
    });

    it('does not sell a cancelled train', async () => {
      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { cancelledAt: NOON, cancelReason: 'Flood' },
      });

      await expectRefused(sell(), 409, 'SALE_CANCELLED');
    });

    it('has the same seats and rules as the website, 6 days before', async () => {
      const later = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
      const change = {
        tripId: later.tripId,
        seats: toSeats([1, 2], later.coaches[0].id),
      };
      await expectRefused(
        sell([], { ...change, to: 'FNN' }),
        409,
        'ONLY_TO_LAST_STATION',
      );

      await sellTicket([], change);
      const quota = await prisma.quotaAllocation.findFirst();
      expect(quota).toMatchObject({ tripId: later.tripId, used: 2 });

      // The station of the customer has sold everything.
      await prisma.quotaAllocation.updateMany({
        data: { used: quota.total },
      });
      await expectRefused(
        sell([], { ...change, seats: toSeats([3], later.coaches[0].id) }),
        409,
        'QUOTA_FULL',
      );
      expect(await readCount()).toBe(2);
    });

    it('nobody can choose cash online', async () => {
      const { booking } = await expectOk(hold([1]), 201);

      const { details } = await expectRefused(
        call('post', `/bookings/${booking.id}/payments`, rahim)
          .set('Idempotency-Key', 'cash-for-nothing-1')
          .send({ provider: 'CASH' }),
        400,
        'INVALID_INPUT',
      );
      expect(details).toEqual({ provider: 'is not a payment company' });
    });
  });

  describe('4 tickets for each NID and day, website and counter together (BR-08)', () => {
    it('4 online: nothing at the counter', async () => {
      const { booking } = await expectOk(hold([1, 2, 3, 4]), 201);
      await markAsPaid(prisma, booking.id);

      const { message } = await expectRefused(
        sell([5], { nid: rahim.nid }),
        409,
        'DAILY_LIMIT',
      );
      expect(message).toMatch(/already has 4 tickets today/);
      // Another customer can buy.
      await sellTicket([5]);
    });

    it('4 at the counter: nothing online', async () => {
      await sellTicket([1, 2, 3, 4], { nid: rahim.nid });

      await expectRefused(hold([5]), 409, 'DAILY_LIMIT');
    });

    it('2 online and 2 at the counter: then nothing anywhere', async () => {
      await expectOk(hold([1, 2]), 201);
      const { message } = await expectRefused(
        sell([3, 4, 5], { nid: rahim.nid }),
        409,
        'DAILY_LIMIT',
      );
      expect(message).toMatch(/only 2 more tickets today/);

      await sellTicket([3, 4], { nid: rahim.nid });

      await expectRefused(hold([5]), 409, 'DAILY_LIMIT');
      await expectRefused(sell([5], { nid: rahim.nid }), 409, 'DAILY_LIMIT');
    });

    it('counts the old NID with and without the year of birth as one person', async () => {
      await sellTicket([1, 2, 3, 4], { nid: `1990${SALMA.nid}` });

      await expectRefused(sell([5]), 409, 'DAILY_LIMIT');
      expect(await readCount()).toBe(4);
    });

    it('a new day has a new limit', async () => {
      await sellTicket([1, 2, 3, 4]);

      // 00:01 in Bangladesh. The train leaves at 15:00.
      currentTime = new Date('2026-12-14T18:01:00Z');
      await sellTicket([5]);
    });

    it('website and counter at the same moment: never more than 4', async () => {
      for (let round = 0; round < 5; round += 1) {
        await clearBookings(prisma);
        const answers = await Promise.all([
          hold([1, 2, 3]),
          sell([4, 5, 6], { nid: rahim.nid }),
          sell([7, 8, 9], { nid: rahim.nid }, otherStaff),
        ]);

        expect(codesOf(answers)).toEqual(['DAILY_LIMIT', 'DAILY_LIMIT', 'OK']);
        expect(await prisma.bookingSeat.count()).toBe(3);
        expect(await readCount(rahim.nid)).toBe(3);
      }
    });
  });

  it('one seat, website and two counters at the same moment: one gets it', async () => {
    for (let round = 0; round < 5; round += 1) {
      await clearBookings(prisma);
      const answers = await Promise.all([
        hold([1]),
        sell([1]),
        sell([1], { nid: '7777777777' }, otherStaff),
      ]);

      expect(codesOf(answers)).toEqual(['OK', 'SEAT_TAKEN', 'SEAT_TAKEN']);
      expect(await prisma.bookingSeat.count()).toBe(1);
    }
  });

  describe('refund at the counter (R22.8, BR-39)', () => {
    it('finds the ticket with the PNR and the NID, and shows the money', async () => {
      const ticket = await sellTicket();

      const { booking } = await expectOk(
        // Another NID form of the same person, and another staff member.
        work('find', ticket, { nid: `1990${SALMA.nid}` }, otherStaff),
      );

      expect(booking).toMatchObject({
        pnr: ticket.pnr,
        status: 'CONFIRMED',
        refund: null,
        cancellation: {
          phase: 'OPEN',
          percent: 25,
          deductionPaisa: PRICE - REFUND,
          refundPaisa: REFUND,
        },
      });
    });

    it('a wrong NID or a wrong PNR finds nothing', async () => {
      const ticket = await sellTicket();

      for (const action of ['find', 'cancel', 'pay-refund']) {
        const extra = action === 'cancel' && { refundPaisa: REFUND };
        await expectRefused(
          work(action, ticket, { nid: '1111111111', ...extra }),
          404,
          'NOT_FOUND',
        );
        await expectRefused(
          work(action, { pnr: 'ABCDEFGH23' }, extra || {}),
          404,
          'NOT_FOUND',
        );
      }
    });

    it('an online ticket is refunded only online', async () => {
      const { booking } = await expectOk(hold([1]), 201);
      const { pnr } = await markAsPaid(prisma, booking.id);

      await expectRefused(
        work('find', { pnr }, { nid: rahim.nid }),
        409,
        'ONLINE_TICKET',
      );
      await expectRefused(
        cancel({ pnr }, { nid: rahim.nid }),
        409,
        'ONLINE_TICKET',
      );
    });

    it('cancels, pays in cash, and gives everything free', async () => {
      const ticket = await sellTicket([1]);

      const { booking } = await expectOk(cancel(ticket, {}, otherStaff));

      expect(booking).toMatchObject({
        status: 'CANCELLED',
        refund: { status: 'PAID', amountPaisa: REFUND },
      });
      expect(await prisma.refund.findFirst()).toMatchObject({
        paidById: otherStaff.id,
        reason: 'CANCELLED_BY_USER',
        deductionPaisa: PRICE - REFUND,
      });
      expect(await readCount()).toBe(0);
      await expectOk(hold([1]), 201);
      const check = await expectOk(
        call('get', `/tickets/${ticket.pnr}`, rahim),
      );
      expect(check.result).toBe('REFUNDED');
    });

    it('gives the seats back to the station, 6 days before', async () => {
      const later = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
      const ticket = await sellTicket([], {
        tripId: later.tripId,
        seats: toSeats([1], later.coaches[0].id),
      });

      // 10% is 38.30.
      await expectOk(cancel(ticket, { refundPaisa: PRICE - 3_830 }));
      expect((await prisma.quotaAllocation.findFirst()).used).toBe(0);
    });

    it('two staff members at the same moment pay only once', async () => {
      for (let round = 0; round < 5; round += 1) {
        await clearBookings(prisma);
        const ticket = await sellTicket([1, 2]);

        const answers = await Promise.all([
          cancel(ticket, { refundPaisa: 2 * REFUND }),
          cancel(ticket, { refundPaisa: 2 * REFUND }, otherStaff),
        ]);

        expect(codesOf(answers)).toEqual(['NOT_A_TICKET', 'OK']);
        expect(await prisma.refund.count()).toBe(1);
        expect(await readCount()).toBe(0);
      }
    });

    it('refuses when the amount on the page is old', async () => {
      const ticket = await sellTicket();
      currentTime = new Date(NOON.getTime() + 4 * 60 * MINUTE);

      await expectRefused(cancel(ticket), 409, 'REFUND_CHANGED');
      expect(await prisma.refund.count()).toBe(0);
    });

    it('gives nothing back in the last 6 hours', async () => {
      const ticket = await sellTicket();
      currentTime = new Date(`${TOMORROW}T04:00:00Z`);

      await expectRefused(cancel(ticket), 409, 'TOO_LATE');
    });

    it('gives nothing back for a holiday train', async () => {
      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { specialOccasion: true },
      });
      const ticket = await sellTicket();
      expect(ticket.isRefundable).toBe(false);

      await expectRefused(cancel(ticket), 409, 'NO_REFUNDS');
    });

    it('a guesser must stop after 30 tries', async () => {
      for (let i = 0; i < 30; i += 1) {
        await work('find', { pnr: 'ABCDEFGH23' });
      }

      await expectRefused(
        work('find', { pnr: 'ABCDEFGH23' }),
        429,
        'TOO_MANY_REQUESTS',
      );
    });
  });

  describe('the railway cancels the train (R22.11)', () => {
    const cancelTrain = () =>
      expectOk(
        call('post', `/admin/trips/${trip.tripId}/cancel`, roles.ADMIN).send({
          reason: 'Flood on the line',
        }),
      );

    it('the refund of 100% waits for a staff member', async () => {
      const ticket = await sellTicket([1, 2]);
      await cancelTrain();

      // The job pays online refunds after 10 minutes, but never cash.
      currentTime = new Date(NOON.getTime() + 60 * MINUTE);
      const logError = jest.spyOn(console, 'error');
      await services.refundService.payDue();
      // The job must not even try it: it would fail again every minute.
      expect(logError).not.toHaveBeenCalled();
      logError.mockRestore();
      const { booking } = await expectOk(work('find', ticket));
      expect(booking).toMatchObject({
        status: 'CANCELLED',
        trip: { cancelReason: 'Flood on the line' },
        refund: { status: 'PENDING', amountPaisa: 2 * PRICE },
      });

      const paid = await expectOk(work('pay-refund', ticket));
      expect(paid.booking.refund.status).toBe('PAID');
      expect((await prisma.refund.findFirst()).paidById).toBe(staff.id);
      await expectRefused(work('pay-refund', ticket), 409, 'NOTHING_TO_PAY');
    });

    it('the customer gets an SMS that says what to do, and no email', async () => {
      await sellTicket();
      await cancelTrain();

      const [sms, ...others] = await prisma.smsLog.findMany();
      expect(others).toEqual([]);
      expect(sms).toMatchObject({ userId: null, phone: SALMA.phone });
      expect(sms.text).toMatch(/BDT 383\. Please bring your ticket and your/);
      expect(await prisma.emailOutbox.count()).toBe(0);
    });

    it('two staff members at the same moment pay only once', async () => {
      const ticket = await sellTicket();
      await cancelTrain();

      const answers = await Promise.all([
        work('pay-refund', ticket),
        work('pay-refund', ticket, {}, otherStaff),
      ]);

      expect(codesOf(answers)).toEqual(['NOTHING_TO_PAY', 'OK']);
    });

    it('a ticket that is not cancelled has nothing to pay', async () => {
      const ticket = await sellTicket();

      await expectRefused(work('pay-refund', ticket), 409, 'NOTHING_TO_PAY');
    });
  });

  describe("today's sales", () => {
    it('shows the cash that must be there', async () => {
      const first = await sellTicket([1, 2]);
      const second = await sellTicket([3]);
      await expectOk(cancel(second));

      const today = await expectOk(call('get', '/counter/sales'));

      expect(today.sales.map(({ id }) => id)).toEqual([second.id, first.id]);
      expect(today).toMatchObject({
        refunds: [{ pnr: second.pnr, amountPaisa: REFUND }],
        soldPaisa: 3 * PRICE,
        refundedPaisa: REFUND,
        cashPaisa: 3 * PRICE - REFUND,
      });
      expect(JSON.stringify(today)).not.toContain(SALMA.nid);
    });

    it('is only for the own sales, and only for this day', async () => {
      const ticket = await sellTicket();
      const EMPTY = { sales: [], refunds: [], cashPaisa: 0 };

      expect(
        await expectOk(call('get', '/counter/sales', otherStaff)),
      ).toMatchObject(EMPTY);
      await expectOk(call('get', `/counter/sales/${ticket.id}`));
      await expectRefused(
        call('get', `/counter/sales/${ticket.id}`, otherStaff),
        404,
        'NOT_FOUND',
      );

      currentTime = new Date(NOON.getTime() + DAY);
      expect(await expectOk(call('get', '/counter/sales'))).toMatchObject(
        EMPTY,
      );
    });
  });

  it('the database refuses a ticket of nobody, or of two people', async () => {
    const { id } = await sellTicket();
    const { booking } = await expectOk(hold([2]), 201);
    const change = (bookingId, data) =>
      prisma.booking.update({ where: { id: bookingId }, data });

    await expect(change(id, { userId: rahim.id })).rejects.toThrow(
      'Booking_channel_check',
    );
    await expect(change(id, { customerNid: null })).rejects.toThrow(
      'Booking_channel_check',
    );
    await expect(change(booking.id, { userId: null })).rejects.toThrow(
      'Booking_channel_check',
    );
    await expect(change(id, { customerNid: '123' })).rejects.toThrow(
      'Booking_customerNid_check',
    );
  });
});
