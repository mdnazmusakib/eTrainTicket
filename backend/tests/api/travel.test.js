const request = require('supertest');

const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { generateTrips } = require('../../src/services/tripGeneration.service');
const { createMemoryCacheStore } = require('../helpers/cacheStores');
const { createTestApp } = require('../helpers/testApp');
const {
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { FIVE_TRAINS } = require('../helpers/testTrains');
const { PEOPLE, bearer, insertUser } = require('../helpers/testUsers');

const stations = require('../../../data/stations.json');

jest.setTimeout(60_000);

// Train 801 stops at Feni (FNN, km 79), Laksam (LKS, km 118) and Bhairab (BHA,
// km 218 of 298).

// Monday 14 December 2026, 12:00 in Dhaka.
const NOW = new Date('2026-12-14T06:00:00Z');
const TOMORROW = '2026-12-15';
/** More than 48 hours away: every station has its own seats. */
const IN_SIX_DAYS = '2026-12-20';

describe('stations, trains and trip search', () => {
  let prisma;
  let app;
  let currentTime;
  let user;

  const get = (path, query) =>
    request(app)
      .get(`/api${path}`)
      .query(query)
      .set('Authorization', bearer(user.id, currentTime));

  /** Searches, and returns the trips by train number. */
  async function search(from, to, date) {
    const { status, body } = await get('/trips', { from, to, date });
    expect(status).toBe(200);

    return new Map(body.trips.map((trip) => [trip.train.number, trip]));
  }
  const classOf = (trip, code) => trip.classes.find((c) => c.code === code);
  const seatsOf = (trip) => trip.classes.map(({ freeSeats }) => freeSeats);

  beforeAll(async () => {
    prisma = createTestClient();
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    user = await insertUser(prisma, PEOPLE.RAHIM);
    await seedReferenceData(prisma, { stations, trains: FIVE_TRAINS });
    // One day before, so the night train of yesterday exists too.
    await generateTrips(prisma, new Date('2026-12-13T06:00:00Z'), 12);
  });

  beforeEach(() => {
    currentTime = NOW;
    ({ app } = createTestApp({ prisma, now: () => currentTime }));
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('GET /stations and /coach-classes (R18.4, R6.3)', () => {
    it('lists all stations with both names, sorted', async () => {
      const { body } = await get('/stations');

      expect(body.stations).toHaveLength(225);
      expect(body.stations).toContainEqual({
        code: 'FNN',
        nameEn: 'Feni',
        nameBn: 'ফেনী',
      });
      const names = body.stations.map(({ nameEn }) => nameEn);
      expect(names.indexOf('Dhaka')).toBeLessThan(names.indexOf('Feni'));
    });

    it('describes the 8 coach classes', async () => {
      const { body } = await get('/coach-classes');

      expect(body.coachClasses).toHaveLength(8);
      expect(body.coachClasses[0]).toEqual({
        code: 'AC_B',
        displayName: 'AC Berth',
        description: expect.any(String),
      });
    });
  });

  describe('GET /coach-classes/:code/layout (R27)', () => {
    it('shows the seats as in the seat map: aisle, gaps and empty places', async () => {
      const { status, body } = await get('/coach-classes/SNIGDHA/layout');
      const { seatCount, aisleAfterColumn, gapsAfterRows, rows } = body.layout;

      expect(status).toBe(200);
      expect({ seatCount, aisleAfterColumn, gapsAfterRows }).toEqual({
        seatCount: 55,
        aisleAfterColumn: 2,
        gapsAfterRows: [8],
      });
      expect(rows).toHaveLength(16);
      expect(rows[0]).toEqual(['1', null, null, null]);
      expect(rows[1]).toEqual(['5', '4', '3', '2']);
    });

    it('names lower and upper berths', async () => {
      const { body } = await get('/coach-classes/AC_B/layout');

      expect(body.layout.rows[0]).toEqual(['LO-1', 'UP-2']);
      expect(body.layout.aisleAfterColumn).toBeNull();
    });

    it('answers 400 for an unknown class', async () => {
      const { status } = await get('/coach-classes/VIP/layout');

      expect(status).toBe(400);
    });
  });

  describe('GET /trains (R20)', () => {
    it('lists the trains by number', async () => {
      const { body } = await get('/trains');

      expect(body.trains.map(({ number }) => number)).toEqual([
        701, 703, 741, 801, 802,
      ]);
    });

    it('shows every stop of a night train in order', async () => {
      const { status, body } = await get('/trains/741');

      expect(status).toBe(200);
      expect(body.train).toMatchObject({ number: 741, offDay: null });
      expect(body.train.stops.map(({ code }) => code)).toEqual(
        FIVE_TRAINS.find(({ number }) => Number(number) === 741).stops.map(
          ({ station }) => station,
        ),
      );
      expect(body.train.stops[0]).toEqual({
        code: 'CGP',
        nameEn: 'Chattogram',
        nameBn: 'চট্টগ্রাম',
        km: 0,
        arrival: null,
        departure: '23:30',
      });
      expect(body.train.stops[1]).toMatchObject({
        code: 'FNN',
        km: 75,
        arrival: '00:50+1',
        departure: '00:52+1',
      });
    });

    it('answers 404 for an unknown number and 400 for a wrong one', async () => {
      expect((await get('/trains/999')).status).toBe(404);
      expect((await get('/trains/abc')).status).toBe(400);
    });
  });

  it('shows everything to guests, except the search (Sakib, 2026-12-15)', async () => {
    const askAsGuest = async (path) =>
      (await request(app).get(`/api${path}`)).status;

    for (const path of [
      '/stations',
      '/coach-classes',
      '/coach-classes/SHOVAN/layout',
      '/trains',
      '/trains/701',
    ]) {
      expect(await askAsGuest(path)).toBe(200);
    }
    expect(await askAsGuest(`/trips?from=CGP&to=DAC&date=${TOMORROW}`)).toBe(
      401,
    );
  });

  describe('GET /trips (R2.5 to R2.8)', () => {
    it('finds the whole route, sorted by departure', async () => {
      const { body } = await get('/trips', {
        from: 'CGP',
        to: 'DAC',
        date: TOMORROW,
      });

      expect(body.trips.map(({ train }) => train.number)).toEqual([
        801, 701, 703, 741,
      ]);
      expect(body.trips[1]).toEqual({
        id: expect.any(Number),
        train: {
          number: 701,
          nameEn: expect.any(String),
          nameBn: expect.any(String),
          rating: null,
        },
        // 07:00 in Dhaka
        departureAt: '2026-12-15T01:00:00.000Z',
        arrivalAt: expect.any(String),
        isHoliday: false,
        isCancelled: false,
        classes: expect.any(Array),
        standing: { phase: 'OPEN', farePaisa: 14_000, freePlaces: 30 },
      });
      expect(classOf(body.trips[1], 'SHOVAN')).toEqual({
        code: 'SHOVAN',
        isExtra: false,
        farePaisa: 37_100,
        freeSeats: 336,
      });
    });

    it('finds a middle part of a route with its own fare (R2.7)', async () => {
      const train801 = (await search('FNN', 'LKS', TOMORROW)).get(801);

      expect(train801.departureAt).toBe('2026-12-15T01:31:00.000Z');
      expect(train801.arrivalAt).toBe('2026-12-15T02:17:00.000Z');
      // Only 39 km, so 60% of 298 km: 178.8 x 1.35 = 241.38 -> 242 + 20
      expect(classOf(train801, 'SHOVAN')).toMatchObject({
        farePaisa: 26_200,
        freeSeats: 336,
      });
    });

    it('uses the date at the boarding station, not at the origin', async () => {
      // 741 leaves Chattogram on the 14th and Feni on the 15th at 00:52.
      const train741 = (await search('FNN', 'DAC', TOMORROW)).get(741);

      expect(train741.departureAt).toBe('2026-12-14T18:52:00.000Z');
    });

    it('does not find trains in the other direction', async () => {
      expect([...(await search('DAC', 'CGP', TOMORROW)).keys()]).toEqual([802]);
    });

    it('does not find a train on its off day', async () => {
      // 701 does not run on Mondays. The 21st is a Monday.
      expect((await search('CGP', 'DAC', '2026-12-21')).has(701)).toBe(false);
    });

    it('shows berths only on the night train', async () => {
      const trips = await search('CGP', 'DAC', TOMORROW);

      expect(classOf(trips.get(741), 'AC_B').freeSeats).toBe(18);
      expect(classOf(trips.get(703), 'AC_B')).toBeUndefined();
    });

    describe('more than 48 hours before', () => {
      it('shows the seats of the boarding station', async () => {
        const fromOrigin = (await search('CGP', 'DAC', IN_SIX_DAYS)).get(703);
        const fromFeni = (await search('FNN', 'DAC', IN_SIX_DAYS)).get(703);

        // Weights: 283, 208, 195, 170, 150 and 111 km, together 1,117.
        // Feni: 336 x 208 / 1117 = 62.57. The origin gets 85 and the 2 seats left over.
        expect(classOf(fromFeni, 'SHOVAN').freeSeats).toBe(62);
        expect(classOf(fromOrigin, 'SHOVAN').freeSeats).toBe(87);
      });

      it('shows a middle part of the route without seats', async () => {
        const trips = await search('FNN', 'LKS', IN_SIX_DAYS);

        expect(trips.size).toBe(3);
        for (const trip of trips.values()) {
          expect(Math.max(...seatsOf(trip))).toBe(0);
        }
      });

      it('shows a station after 65% of the route without seats', async () => {
        const trip = (await search('BHA', 'DAC', IN_SIX_DAYS)).get(801);

        expect(Math.max(...seatsOf(trip))).toBe(0);
      });

      it('opens the middle part exactly 48 hours before', async () => {
        // 801 leaves Chattogram on the 20th at 06:00.
        const seatsAt = async (time) => {
          currentTime = new Date(time);
          const trip = (await search('FNN', 'LKS', IN_SIX_DAYS)).get(801);
          return classOf(trip, 'SHOVAN').freeSeats;
        };

        expect(await seatsAt('2026-12-17T23:59:59.999Z')).toBe(0);
        expect(await seatsAt('2026-12-18T00:00:00Z')).toBe(336);
      });
    });

    describe('the last minutes', () => {
      // 703 leaves Chattogram today at 15:00 and Feni at 16:22.
      const tripAt = async (time, from) => {
        currentTime = new Date(time);
        return (await search(from, 'DAC', '2026-12-14')).get(703);
      };

      it('sells until 30 minutes before, at each station', async () => {
        const before = await tripAt('2026-12-14T08:29:59Z', 'CGP');
        const after = await tripAt('2026-12-14T08:30:00Z', 'CGP');
        const inFeni = await tripAt('2026-12-14T08:30:00Z', 'FNN');

        expect(classOf(before, 'SHOVAN').freeSeats).toBe(336);
        expect(Math.max(...seatsOf(after))).toBe(0);
        expect(classOf(inFeni, 'SHOVAN').freeSeats).toBe(336);
      });

      it('hides a train only after it has left', async () => {
        expect(await tripAt('2026-12-14T08:59:59Z', 'CGP')).toBeDefined();
        expect(await tripAt('2026-12-14T09:00:00Z', 'CGP')).toBeUndefined();
        expect(await tripAt('2026-12-14T09:00:00Z', 'FNN')).toBeDefined();
      });
    });

    it('sells every train of the last day, from 00:00 on (BR-17)', async () => {
      // 14 December, 00:00 in Dhaka. 741 leaves only at 23:30 on the 24th.
      currentTime = new Date('2026-12-13T18:00:00Z');
      const trips = await search('CGP', 'DAC', '2026-12-24');

      for (const number of [801, 703, 741]) {
        expect(Math.min(...seatsOf(trips.get(number)))).toBeGreaterThan(0);
      }
    });

    it.each([
      ['no date', { date: undefined }, 'date'],
      ['a date that does not exist', { date: '2026-12-32' }, 'date'],
      ['yesterday', { date: '2026-12-13' }, 'date'],
      // Its trips exist already, but the sale opens tomorrow (BR-13).
      ['a date after the last day', { date: '2026-12-25' }, 'date'],
      ['an unknown station', { to: 'XYZ' }, 'to'],
      ['two equal stations', { to: 'CGP' }, 'to'],
      ['two values for one field', { from: ['CGP', 'FNN'] }, 'from'],
      ['a field that does not exist', { user: 'admin' }, 'user'],
    ])('refuses %s', async (_, change, field) => {
      const { status, body } = await get('/trips', {
        from: 'CGP',
        to: 'DAC',
        date: TOMORROW,
        ...change,
      });

      expect(status).toBe(400);
      expect(body.error.details).toEqual({ [field]: expect.any(String) });
    });

    it('allows 60 searches per minute (R15.2)', async () => {
      const ask = () => get('/trips', {});
      for (let i = 0; i < 60; i += 1) {
        expect((await ask()).status).toBe(400);
      }

      const { status, headers } = await ask();

      expect(status).toBe(429);
      expect(headers['retry-after']).toBe('60');
    });
  });

  describe('with a cache (R14)', () => {
    let store;

    beforeEach(() => {
      store = createMemoryCacheStore();
      ({ app } = createTestApp({
        prisma,
        now: () => currentTime,
        cacheStore: store,
      }));
    });

    it.each([
      ['/stations', undefined, 3600],
      ['/trains', undefined, 3600],
      ['/trains/701', undefined, 3600],
      ['/trips', { from: 'CGP', to: 'DAC', date: TOMORROW }, 30],
    ])(
      '%s gives the same answer from the cache',
      async (path, query, seconds) => {
        const first = await get(path, query);
        const times = [...store.saved.values()].map((entry) => entry.seconds);
        const second = await get(path, query);

        expect(times).toContain(seconds);
        expect(second.status).toBe(200);
        expect(second.body).toEqual(first.body);
      },
    );

    it('asks the database only once', async () => {
      const findMany = jest.spyOn(prisma.trip, 'findMany');
      await search('CGP', 'DAC', TOMORROW);
      await search('CGP', 'DAC', TOMORROW);
      const questions = findMany.mock.calls.map(([{ where }]) => where);
      findMany.mockRestore();

      // The trains of the day: only once.
      expect(questions.filter((where) => 'serviceDate' in where)).toHaveLength(
        1,
      );
      // What the railway has cancelled: each time, so nobody sees old news.
      expect(questions.filter((where) => 'cancelledAt' in where)).toHaveLength(
        2,
      );
    });

    it('never saves the time, so a saved search still closes', async () => {
      await search('CGP', 'DAC', '2026-12-14');

      currentTime = new Date('2026-12-14T08:30:00Z');
      const trip = (await search('CGP', 'DAC', '2026-12-14')).get(703);

      expect(Math.max(...seatsOf(trip))).toBe(0);
    });

    it('does not mix up different searches', async () => {
      await search('CGP', 'DAC', TOMORROW);

      expect(
        (await search('CGP', 'DAC', IN_SIX_DAYS)).get(703).departureAt,
      ).toBe('2026-12-20T09:00:00.000Z');
      expect((await search('DAC', 'CGP', TOMORROW)).has(802)).toBe(true);
    });
  });
});
