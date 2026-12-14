const { isDeepStrictEqual } = require('node:util');

const { isNightTrain } = require('../domain/nightTrain');
const { parseStopTime } = require('../domain/stopTime');
const stationRepository = require('../repositories/station.repository');
const trainRepository = require('../repositories/train.repository');
const { parseReferenceData } = require('../validators/referenceData.validator');

// WHY so long: Prisma stops a transaction after 5 seconds by default. The seed
// sends about 350 commands, and an online database answers each one slowly.
const TRANSACTION_TIMEOUT_MS = 120_000;

/** @param {string | undefined} text a timetable time; undefined = no such time at this stop */
function parseOptionalTime(text) {
  return text === undefined
    ? { minutes: null, dayOffset: null }
    : parseStopTime(text);
}

/** Converts one stop from the file into a TrainStop row, still without its trainId. */
function toStopRow(stop, stopIndex, stationIdByCode) {
  const arrive = parseOptionalTime(stop.arrive);
  const depart = parseOptionalTime(stop.depart);

  return {
    stopIndex,
    stationId: stationIdByCode.get(stop.station),
    km: stop.km,
    arriveMin: arrive.minutes,
    arriveDayOffset: arrive.dayOffset,
    departMin: depart.minutes,
    departDayOffset: depart.dayOffset,
  };
}

/** Saves one train without its stops, and returns the stop rows it should have. */
async function saveTrain(tx, train, stationIdByCode) {
  const stops = train.stops.map((stop, index) =>
    toStopRow(stop, index, stationIdByCode),
  );
  const trainId = await trainRepository.upsertTrain(tx, {
    number: train.number,
    nameEn: train.nameEn,
    nameBn: train.nameBn,
    offDay: train.offDay,
    isNightComputed: isNightTrain(stops),
  });

  return { trainId, stops: stops.map((stop) => ({ trainId, ...stop })) };
}

/** Rewrites the stops of only those trains whose route or times changed. */
async function saveChangedStops(tx, wantedTrains) {
  const savedStops = await trainRepository.findStops(
    tx,
    wantedTrains.map(({ trainId }) => trainId),
  );
  const savedByTrain = Map.groupBy(savedStops, ({ trainId }) => trainId);
  const changedTrains = wantedTrains.filter(
    ({ trainId, stops }) =>
      !isDeepStrictEqual(savedByTrain.get(trainId), stops),
  );

  if (changedTrains.length === 0) return;

  await trainRepository.replaceStops(
    tx,
    changedTrains.map(({ trainId }) => trainId),
    changedTrains.flatMap(({ stops }) => stops),
  );
}

/**
 * Loads the stations, trains and stops (R2.1). Running it again with the same
 * files changes nothing. Trains missing from the files are not deleted, because
 * organizers can add their own (BR-10).
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {{ stations: unknown, trains: unknown }} files the contents of the two JSON files
 * @returns {Promise<{ stations: number, trains: number, stops: number }>} how many the files contain
 * @throws {Error} when the files break a rule, or the database refuses a row
 */
async function seedReferenceData(prisma, files) {
  const { stations, trains } = parseReferenceData(files);

  // WHY one transaction: if anything fails halfway, the database goes back to
  // how it was. A half-loaded timetable would look valid but give wrong results.
  return prisma.$transaction(
    async (tx) => {
      const stationIdByCode = await stationRepository.upsertStations(
        tx,
        stations,
      );
      const savedTrains = [];
      for (const train of trains) {
        savedTrains.push(await saveTrain(tx, train, stationIdByCode));
      }
      await saveChangedStops(tx, savedTrains);

      return {
        stations: stations.length,
        trains: trains.length,
        stops: savedTrains.flatMap(({ stops }) => stops).length,
      };
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}

module.exports = { seedReferenceData };
