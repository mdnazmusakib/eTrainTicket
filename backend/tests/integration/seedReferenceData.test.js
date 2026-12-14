const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const {
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');

const stations = require('../../../data/stations.json');
const trains = require('../../../data/trains_updated.json');

// The real files have 1,669 stops, so loading them needs more than Jest's 5 seconds.
jest.setTimeout(60_000);

describe('seedReferenceData', () => {
  let prisma;

  /** Everything in the three tables, in a fixed order, ids included. */
  async function readAllRows() {
    return {
      stations: await prisma.station.findMany({ orderBy: { id: 'asc' } }),
      trains: await prisma.train.findMany({ orderBy: { id: 'asc' } }),
      stops: await prisma.trainStop.findMany({ orderBy: { id: 'asc' } }),
    };
  }

  function findTrain(number) {
    return prisma.train.findUniqueOrThrow({
      where: { number },
      include: {
        stops: { orderBy: { stopIndex: 'asc' }, include: { station: true } },
      },
    });
  }

  beforeAll(async () => {
    prisma = createTestClient();
    await clearReferenceData(prisma);
    await seedReferenceData(prisma, { stations, trains });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('loads 225 stations, 122 trains and 1,669 stops (R2.1)', async () => {
    expect(await prisma.station.count()).toBe(225);
    expect(await prisma.train.count()).toBe(122);
    expect(await prisma.trainStop.count()).toBe(1669);
  });

  it('marks 32 trains as night trains (BR-16)', async () => {
    expect(await prisma.train.count({ where: { isNightComputed: true } })).toBe(
      32,
    );
  });

  it('changes nothing, not even an id, when it runs a second time', async () => {
    const before = await readAllRows();

    await seedReferenceData(prisma, { stations, trains });

    expect(await readAllRows()).toEqual(before);
  });

  it("keeps the organizer's night choice when it runs again (BR-16)", async () => {
    const setOverride = (isNightOverride) =>
      prisma.train.update({
        where: { number: 701 },
        data: { isNightOverride },
      });
    await setOverride(true);

    await seedReferenceData(prisma, { stations, trains });

    expect((await findTrain(701)).isNightOverride).toBe(true);
    await setOverride(null);
  });

  it('stores train 701 as in the timetable', async () => {
    const train = await findTrain(701);

    expect(train).toMatchObject({ offDay: 1, isNightComputed: false });
    expect(train.stops.at(0)).toMatchObject({
      station: { code: 'CGP' },
      km: 0,
      arriveMin: null,
      arriveDayOffset: null,
      departMin: 420,
      departDayOffset: 0,
    });
    expect(train.stops.at(-1)).toMatchObject({
      station: { code: 'DAC' },
      km: 260,
      arriveMin: 715,
      arriveDayOffset: 0,
      departMin: null,
      departDayOffset: null,
    });
  });

  it('keeps the zero-minute leg of train 799 as given', async () => {
    const { stops } = await findTrain(799);
    const from = stops.find((stop) => stop.station.code === 'BDY');
    const to = stops.find((stop) => stop.station.code === 'NRN');

    expect(from.departMin).toBe(13 * 60 + 34);
    expect(to.arriveMin).toBe(from.departMin);
  });

  it('stores both days when train 747 waits across midnight', async () => {
    const { stops } = await findTrain(747);

    expect(stops.find((stop) => stop.station.code === 'CHU')).toMatchObject({
      arriveMin: 23 * 60 + 57,
      arriveDayOffset: 0,
      departMin: 0,
      departDayOffset: 1,
    });
  });

  describe('when the files change or contain a mistake', () => {
    // Each test changes its own copy, then the real files are loaded again.
    let changed;

    beforeEach(() => {
      changed = structuredClone({ stations, trains });
    });

    afterEach(async () => {
      await clearReferenceData(prisma);
      await seedReferenceData(prisma, { stations, trains });
    });

    it('removes a stop that is no longer in the file', async () => {
      const train = changed.trains.find(({ number }) => number === 799);
      const [removed] = train.stops.splice(1, 1);

      await seedReferenceData(prisma, changed);

      const { stops } = await findTrain(799);
      expect(stops.map((stop) => stop.station.code)).toEqual(
        train.stops.map((stop) => stop.station),
      );
      expect(stops.map((stop) => stop.station.code)).not.toContain(
        removed.station,
      );
    });

    it('writes nothing when the file breaks a rule', async () => {
      const before = await readAllRows();
      changed.stations[0].nameEn = 'Changed';
      changed.trains.at(-1).stops[0].station = 'XXX';

      await expect(seedReferenceData(prisma, changed)).rejects.toThrow(
        'unknown station',
      );

      expect(await readAllRows()).toEqual(before);
    });

    it('undoes everything when the database refuses a row halfway', async () => {
      const before = await readAllRows();
      changed.stations[0].nameEn = 'Changed';
      // Valid for our checks, but too big for a PostgreSQL integer column.
      changed.trains.at(-1).stops.at(-1).km = 3_000_000_000;

      await expect(seedReferenceData(prisma, changed)).rejects.toThrow();

      expect(await readAllRows()).toEqual(before);
    });
  });

  describe('the database itself', () => {
    it('refuses a second station with the same code', async () => {
      await expect(
        prisma.station.create({
          data: { code: 'DAC', nameEn: 'Copy', nameBn: 'Copy' },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('refuses a second train with the same number', async () => {
      await expect(
        prisma.train.create({
          data: {
            number: 701,
            nameEn: 'Copy',
            nameBn: 'Copy',
            isNightComputed: false,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it.each([
      ['position', (last) => ({ stopIndex: last.stopIndex })],
      ['station', (last) => ({ stationId: last.stationId })],
    ])('refuses the same %s twice on one train', async (_name, duplicate) => {
      const train = await findTrain(701);
      const last = train.stops.at(-1);
      const usedStationIds = train.stops.map((stop) => stop.stationId);
      const unusedStation = await prisma.station.findFirstOrThrow({
        where: { id: { notIn: usedStationIds } },
      });

      await expect(
        prisma.trainStop.create({
          data: {
            trainId: train.id,
            stopIndex: last.stopIndex + 1,
            stationId: unusedStation.id,
            km: last.km + 1,
            ...duplicate(last),
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('refuses to delete a station that a train uses', async () => {
      await expect(
        prisma.station.delete({ where: { code: 'DAC' } }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });
  });
});
