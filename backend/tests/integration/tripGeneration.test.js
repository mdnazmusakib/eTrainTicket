const { CoachClass } = require('@prisma/client');

const { COACH_CLASSES } = require('../../src/domain/coachClasses');
const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { generateTrips } = require('../../src/services/tripGeneration.service');
const {
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');

const stations = require('../../../data/stations.json');
const trains = require('../../../data/trains_updated.json');

// One run writes about 23,000 coaches.
jest.setTimeout(300_000);

// Monday 14 December 2026, 12:00 in Dhaka. A fixed "now" gives the same result every day.
const NOW = new Date('2026-12-14T06:00:00Z');

// Runs every day, so it has a trip on any date, and is not a night train.
const DAILY_DAY_TRAIN = 703;

const date = (text) => new Date(`${text}T00:00:00Z`);

describe('generateTrips (R2.2, R24)', () => {
  let prisma;

  async function readAllRows() {
    return {
      trips: await prisma.trip.findMany({ orderBy: { id: 'asc' } }),
      coaches: await prisma.coach.findMany({ orderBy: { id: 'asc' } }),
    };
  }

  function findTrip(number, day) {
    return prisma.trip.findFirst({
      where: { train: { number }, serviceDate: date(day) },
      include: { coaches: { orderBy: { position: 'asc' } } },
    });
  }

  beforeAll(async () => {
    prisma = createTestClient();
    await clearReferenceData(prisma);
    await seedReferenceData(prisma, { stations, trains });
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.$disconnect();
  });

  describe('a normal run for 12 days', () => {
    let result;

    beforeAll(async () => {
      result = await generateTrips(prisma, NOW);
    });

    it('creates 1,284 trips with 25,070 coaches', async () => {
      expect(result).toEqual({ trips: 1284, coaches: 25070 });
      expect(await prisma.trip.count()).toBe(1284);
      expect(await prisma.coach.count()).toBe(25070);
    });

    it('covers today and the next 11 days, without the off days (BR-13)', async () => {
      const groups = await prisma.trip.groupBy({
        by: ['serviceDate'],
        orderBy: { serviceDate: 'asc' },
        _count: true,
      });

      // Counted from the file, not with the code under test.
      const expected = Array.from({ length: 12 }, (_, index) => {
        const serviceDate = new Date(Date.UTC(2026, 11, 14 + index));
        const weekday = serviceDate.getUTCDay();
        return {
          serviceDate,
          _count: trains.filter((train) => train.offDay !== weekday).length,
        };
      });
      expect(groups).toEqual(expected);
    });

    it('train 701 does not run on Monday, its off day', async () => {
      expect(await findTrip(701, '2026-12-14')).toBeNull();
      expect(await findTrip(701, '2026-12-15')).not.toBeNull();
    });

    it('stores the departure of 07:00 in Dhaka as 01:00 UTC', async () => {
      const trip = await findTrip(701, '2026-12-15');

      expect(trip.departureAt).toEqual(new Date('2026-12-15T01:00:00Z'));
    });

    it('gives day trains 981 seats and night trains 1,021', async () => {
      const countSeats = (trip) =>
        trip.coaches.reduce((sum, coach) => sum + coach.seatCount, 0);
      const dayTrip = await findTrip(701, '2026-12-15');
      const nightTrip = await findTrip(747, '2026-12-15');

      expect(dayTrip.coaches).toHaveLength(19);
      expect(countSeats(dayTrip)).toBe(981);
      expect(nightTrip.coaches).toHaveLength(21);
      expect(countSeats(nightTrip)).toBe(1021);
    });

    it('puts berth coaches only on night trains (R6.2)', async () => {
      const berthCoachesOnDayTrains = await prisma.coach.count({
        where: {
          classCode: { in: ['AC_B', 'F_BERTH'] },
          trip: { train: { isNightComputed: false } },
        },
      });

      expect(berthCoachesOnDayTrains).toBe(0);
    });

    it('changes nothing when it runs a second time', async () => {
      const before = await readAllRows();

      expect(await generateTrips(prisma, NOW)).toEqual({
        trips: 0,
        coaches: 0,
      });

      expect(await readAllRows()).toEqual(before);
    });

    it('adds only the new day when it runs on the next day', async () => {
      const tomorrow = new Date('2026-12-15T06:00:00Z');

      await generateTrips(prisma, tomorrow);

      // 26 December 2026 is a Saturday.
      const added = await prisma.trip.count({
        where: { serviceDate: date('2026-12-26') },
      });
      expect(added).toBe(trains.filter((train) => train.offDay !== 6).length);
      expect(await prisma.trip.count()).toBe(1284 + added);
    });
  });

  describe('special situations, one day', () => {
    beforeEach(async () => {
      await prisma.trip.deleteMany();
    });

    it("follows the organizer's night choice (BR-16)", async () => {
      const setOverride = (isNightOverride) =>
        prisma.train.update({
          where: { number: DAILY_DAY_TRAIN },
          data: { isNightOverride },
        });
      await setOverride(true);

      await generateTrips(prisma, NOW, 1);

      await setOverride(null);
      expect(
        (await findTrip(DAILY_DAY_TRAIN, '2026-12-14')).coaches,
      ).toHaveLength(21);
    });

    it('skips special trains, which an organizer plans (BR-10)', async () => {
      // Only a train with a number from 901 can be special.
      const change = (from, data) =>
        prisma.train.update({ where: { number: from }, data });
      await change(DAILY_DAY_TRAIN, { number: 901, isSpecial: true });

      const { trips } = await generateTrips(prisma, NOW, 1);

      await change(901, { number: DAILY_DAY_TRAIN, isSpecial: false });
      expect(trips).toBe(96);
      expect(await findTrip(DAILY_DAY_TRAIN, '2026-12-14')).toBeNull();
    });

    it('creates every trip once when 5 runs start together', async () => {
      const runs = Array.from({ length: 5 }, () =>
        generateTrips(prisma, NOW, 1),
      );

      const results = await Promise.all(runs);

      // Monday: 97 trips, 26 of them at night.
      expect(await prisma.trip.count()).toBe(97);
      expect(await prisma.coach.count()).toBe(26 * 21 + 71 * 19);
      expect(results.reduce((sum, { trips }) => sum + trips, 0)).toBe(97);
    });

    it('leaves no trip without coaches when saving coaches fails', async () => {
      const failOnCoaches = () => {
        throw new Error('simulated failure');
      };
      const failingClient = prisma.$extends({
        query: {
          coach: { create: failOnCoaches, createMany: failOnCoaches },
        },
      });

      await expect(generateTrips(failingClient, NOW, 1)).rejects.toThrow(
        'simulated failure',
      );

      expect(await prisma.trip.count()).toBe(0);
    });
  });

  describe('the database itself', () => {
    beforeAll(async () => {
      await prisma.trip.deleteMany();
      await generateTrips(prisma, NOW, 1);
    });

    it('knows the same coach classes as the code', () => {
      expect(Object.keys(CoachClass).sort()).toEqual(
        Object.keys(COACH_CLASSES).sort(),
      );
    });

    it('refuses a second trip of one train on one date', async () => {
      const { trainId, serviceDate, departureAt } = await findTrip(
        DAILY_DAY_TRAIN,
        '2026-12-14',
      );

      await expect(
        prisma.trip.create({ data: { trainId, serviceDate, departureAt } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it.each([
      ['code', { code: 'KA', position: 99 }],
      ['position', { code: 'XTRA-KA', position: 1 }],
    ])('refuses the same coach %s twice in one trip', async (_name, data) => {
      const { id } = await findTrip(DAILY_DAY_TRAIN, '2026-12-14');

      await expect(
        prisma.coach.create({
          data: { ...data, tripId: id, classCode: 'SHOVAN', seatCount: 56 },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('accepts an extra coach named XTRA-KA (BR-46)', async () => {
      const { id } = await findTrip(DAILY_DAY_TRAIN, '2026-12-14');

      const coach = await prisma.coach.create({
        data: {
          tripId: id,
          classCode: 'SHOVAN',
          code: 'XTRA-KA',
          position: 20,
          seatCount: 56,
        },
      });

      expect(coach.code).toBe('XTRA-KA');
    });
  });
});
