const request = require('supertest');

const {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createMemoryCacheStore } = require('../helpers/cacheStores');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;

describe('seat map and free seats (R2.6, R3.1, R14.2, R26)', () => {
  let prisma;
  let app;
  let currentTime;
  let rahim;
  let karim;
  let trip;

  const call = (method, path, user = rahim) => {
    const agent = request(app);
    return agent[method](`/api${path}`).set(
      'Authorization',
      bearer(user.id, currentTime),
    );
  };

  const askSeatMap = (change = {}, { user, tripId = trip.tripId } = {}) =>
    call('get', `/trips/${tripId}/seat-map`, user).query({
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      ...change,
    });
  const classOf = ({ classes }, code = 'SHOVAN') =>
    classes.find((item) => item.code === code);
  async function getSeatMap(change, options) {
    const { status, body } = await askSeatMap(change, options);
    expect(status).toBe(200);
    return body.seatMap;
  }

  /** The free SHOVAN seats of this train in the search. */
  async function searchFreeSeats(from, to, date = TOMORROW, number = 703) {
    const { body } = await call('get', '/trips').query({ from, to, date });
    const found = body.trips.find(({ train }) => train.number === number);
    return found.classes.find(({ code }) => code === 'SHOVAN').freeSeats;
  }

  async function hold(user, numbers, { target = trip, ...change } = {}) {
    const { status, body } = await call('post', '/bookings', user).send({
      tripId: target.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({
        coachId: target.coaches[0].id,
        seatNumber,
      })),
      ...change,
    });
    expect(status).toBe(201);
    return body.booking;
  }
  const pay = (id) =>
    prisma.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
    ({ app } = createTestApp({
      prisma,
      now: () => currentTime,
      // A real cache: free seats must be right also in a saved search.
      cacheStore: createMemoryCacheStore(),
    }));
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('GET /trips/:tripId/seat-map', () => {
    it('shows an empty train', async () => {
      const seatMap = await getSeatMap({ class: 'SNIGDHA' });

      expect(seatMap).toMatchObject({
        train: { number: 703, nameEn: expect.any(String) },
        departureAt: '2026-12-15T09:00:00.000Z',
        phase: 'OPEN',
        ticketsLeftToday: 4,
      });
      // 283 km x 3.20 = 905.6 -> 906 + 20
      expect(classOf(seatMap, 'SNIGDHA')).toEqual({
        code: 'SNIGDHA',
        freeSeats: 165,
        farePaisa: 92_600,
      });
      // The tabs of the other classes. 703 is a day train, so it has no berths.
      expect(seatMap.classes.map(({ code }) => code)).toEqual([
        'SHOVAN',
        'S_CHAIR',
        'F_SEAT',
        'F_CHAIR',
        'SNIGDHA',
        'AC_S',
      ]);
      expect(seatMap.layout.rows[0]).toEqual([
        { seatNumber: 1, place: '1' },
        null,
        null,
        null,
      ]);
      expect(seatMap.coaches).toEqual(
        ['PA', 'PHA', 'BA'].map((code) => ({
          id: expect.any(Number),
          code,
          seatCount: 55,
          freeSeats: 55,
          takenSeats: {},
        })),
      );
    });

    it('shows who has the seats: me, somebody else, or sold', async () => {
      await hold(rahim, [1]);
      await hold(karim, [2]);
      await pay((await hold(karim, [3])).id);
      await pay((await hold(rahim, [4])).id);

      const seatMap = await getSeatMap();

      expect(seatMap.coaches[0].takenSeats).toEqual({
        1: 'MINE',
        2: 'IN_PROGRESS',
        3: 'BOOKED',
        4: 'BOOKED',
      });
      expect(seatMap.coaches[1].takenSeats).toEqual({});
      expect(seatMap.coaches.map(({ freeSeats }) => freeSeats)).toEqual([
        52, 56, 56, 56, 56, 56,
      ]);
      expect(classOf(seatMap).freeSeats).toBe(336 - 4);
      // Rahim has 2 tickets today.
      expect(seatMap.ticketsLeftToday).toBe(2);
    });

    it('never says who the other person is', async () => {
      await hold(karim, [2]);

      const { text } = await askSeatMap();

      expect(text).not.toMatch(/userId|nid"|phone|"name"|Passenger/i);
    });

    it('shows a seat only for the part of the route where it is taken', async () => {
      await hold(karim, [1], { from: 'CGP', to: 'LKS' });

      const takenIn = async (from, to) =>
        (await getSeatMap({ from, to })).coaches[0].takenSeats;
      expect(await takenIn('FNN', 'CML')).toEqual({ 1: 'IN_PROGRESS' });
      expect(await takenIn('LKS', 'DAC')).toEqual({});
    });

    it('shows a seat as sold when it is sold on one part and held on another', async () => {
      await pay((await hold(karim, [1], { from: 'LKS' })).id);
      await hold(rahim, [1], { to: 'LKS' });

      const seatMap = await getSeatMap();

      expect(seatMap.coaches[0].takenSeats).toEqual({ 1: 'BOOKED' });
      expect(classOf(seatMap).freeSeats).toBe(335);
    });

    it('shows a seat as free when the time of the hold is over', async () => {
      await hold(karim, [1]);

      currentTime = new Date(NOON.getTime() + 8 * MINUTE - 1);
      expect((await getSeatMap()).coaches[0].takenSeats).not.toEqual({});
      currentTime = new Date(NOON.getTime() + 8 * MINUTE);
      expect((await getSeatMap()).coaches[0].takenSeats).toEqual({});
    });

    it('allows 120 requests per minute for each user', async () => {
      const ask = async () => (await askSeatMap({ class: 'VIP' })).status;
      for (let index = 0; index < 120; index += 1) {
        await ask();
      }

      expect(await ask()).toBe(429);
    });

    it('needs a login (Sakib, 2026-12-15)', async () => {
      const { status } = await request(app)
        .get(`/api/trips/${trip.tripId}/seat-map`)
        .query({ from: 'CGP', to: 'DAC', class: 'SHOVAN' });

      expect(status).toBe(401);
    });

    it.each([
      ['an unknown class', { class: 'VIP' }, 'class'],
      ['a class that this train does not have', { class: 'AC_B' }, 'class'],
      ['the other direction', { from: 'DAC', to: 'CGP' }, 'to'],
      ['no destination', { to: undefined }, 'to'],
    ])('refuses %s', async (_, change, field) => {
      const { status, body } = await askSeatMap(change);

      expect(status).toBe(400);
      expect(body.error.details).toEqual({ [field]: expect.any(String) });
    });

    it('answers 404 for an unknown trip and 400 for a wrong number', async () => {
      expect((await askSeatMap({}, { tripId: 2_147_483_647 })).status).toBe(
        404,
      );
      expect((await askSeatMap({}, { tripId: 'abc' })).status).toBe(400);
    });
  });

  describe('free seats in the search', () => {
    it('go down after a hold, at once and only on this part of the route', async () => {
      expect(await searchFreeSeats('FNN', 'DAC')).toBe(336);

      await hold(karim, [1, 2], { from: 'CGP', to: 'LKS' });

      expect(await searchFreeSeats('FNN', 'DAC')).toBe(334);
      expect(await searchFreeSeats('LKS', 'DAC')).toBe(336);
      // The other train did not change.
      expect(await searchFreeSeats('CGP', 'DAC', TOMORROW, 741)).toBe(336);
    });

    it('count a seat once, also with two passengers on it', async () => {
      await hold(karim, [1], { from: 'CGP', to: 'LKS' });
      await hold(rahim, [1], { from: 'LKS', to: 'DAC' });

      expect(await searchFreeSeats('CGP', 'DAC')).toBe(335);
    });

    it('come back when the hold is over, and stay away when it is paid', async () => {
      await hold(karim, [1]);
      await pay((await hold(rahim, [2])).id);

      currentTime = new Date(NOON.getTime() + 8 * MINUTE);

      expect(await searchFreeSeats('CGP', 'DAC')).toBe(335);
    });

    it('go down only at the own station before the open pool (R7.2)', async () => {
      const target = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
      await hold(karim, [1, 2], { target, from: 'FNN' });

      expect(await searchFreeSeats('FNN', 'DAC', IN_SIX_DAYS)).toBe(60);
      expect(await searchFreeSeats('CGP', 'DAC', IN_SIX_DAYS)).toBe(87);
      const seatMap = await getSeatMap(
        { from: 'FNN' },
        { tripId: target.tripId },
      );
      expect(seatMap.phase).toBe('QUOTA');
      expect(classOf(seatMap).freeSeats).toBe(60);

      // At the end of the hold, also before any job has run.
      currentTime = new Date(NOON.getTime() + 8 * MINUTE);
      expect(await searchFreeSeats('FNN', 'DAC', IN_SIX_DAYS)).toBe(62);
      expect(await prisma.quotaAllocation.findFirst()).toMatchObject({
        used: 2,
      });
    });
  });
});
