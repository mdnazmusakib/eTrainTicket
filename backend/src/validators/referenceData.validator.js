const { z } = require('zod');

const { STOP_TIME_PATTERN, parseStopTime } = require('../domain/stopTime');

const MINUTES_PER_DAY = 24 * 60;

const name = z.string().trim().min(1);
// WHY abort: checkRoute() below compares times, which is impossible when one of
// them is misspelled. Zod then reports the misspelled time and skips checkRoute().
const stopTime = z.string().regex(STOP_TIME_PATTERN, {
  error: 'must look like 07:00 or 00:28+1',
  abort: true,
});

const stationSchema = z.strictObject({
  code: z.string().regex(/^[A-Z0-9]+$/, 'must be capital letters or digits'),
  nameEn: name,
  nameBn: name,
});

const stopSchema = z.strictObject({
  station: z.string(),
  arrive: stopTime.optional(),
  depart: stopTime.optional(),
  km: z.int().min(0),
});

const trainSchema = z.strictObject({
  number: z.int().positive(),
  nameEn: name,
  nameBn: name,
  offDay: z.int().min(0).max(6).nullable(),
  offDayNames: z.unknown(),
  stops: z.array(stopSchema).min(2),
});

/** Turns "00:28+1" into 1468, so times on different days can be compared. */
function toRouteMinute(text) {
  const { minutes, dayOffset } = parseStopTime(text);
  return minutes + dayOffset * MINUTES_PER_DAY;
}

/** Reports every value that appears more than once in a list. */
function reportDuplicates(values, label, ctx) {
  const seen = new Set();

  values.forEach((value) => {
    if (seen.has(value)) {
      ctx.addIssue({
        code: 'custom',
        message: `${label} ${value} is repeated`,
      });
    }
    seen.add(value);
  });
}

/** Checks the rules that need the whole route, not one stop at a time. */
function checkRoute(train, stationCodes, ctx) {
  const report = (stop, problem) =>
    ctx.addIssue({
      code: 'custom',
      message: `train ${train.number}, stop ${stop.station}: ${problem}`,
    });
  let previousKm = -1;
  let previousMinute = 0;

  train.stops.forEach((stop, index) => {
    const isFirst = index === 0;
    const isLast = index === train.stops.length - 1;

    if (!stationCodes.has(stop.station)) report(stop, 'unknown station');
    if (isFirst && stop.km !== 0) report(stop, 'the origin must be at km 0');
    if (stop.km <= previousKm) report(stop, 'km must increase');
    if (isFirst === (stop.arrive !== undefined)) {
      report(stop, 'every stop except the origin needs an arrival time');
    }
    if (isLast === (stop.depart !== undefined)) {
      report(stop, 'every stop except the last needs a departure time');
    }

    // WHY < and not <=: the timetable has 8 legs of zero minutes, because it
    // is rounded to whole minutes. They are loaded as given.
    for (const time of [stop.arrive, stop.depart]) {
      if (time === undefined) continue;
      const minute = toRouteMinute(time);
      if (minute < previousMinute) report(stop, 'time goes backwards');
      previousMinute = minute;
    }
    previousKm = stop.km;
  });

  reportDuplicates(
    train.stops.map((stop) => stop.station),
    `train ${train.number}: station`,
    ctx,
  );
}

/** The two data files together, because stops refer to station codes. */
const referenceDataSchema = z
  .object({
    stations: z.array(stationSchema).min(1),
    trains: z.array(trainSchema).min(1),
  })
  .superRefine(({ stations, trains }, ctx) => {
    const stationCodes = new Set(stations.map((station) => station.code));

    reportDuplicates(
      stations.map((station) => station.code),
      'station code',
      ctx,
    );
    reportDuplicates(
      trains.map((train) => train.number),
      'train number',
      ctx,
    );
    trains.forEach((train) => checkRoute(train, stationCodes, ctx));
  });

/**
 * Checks the station and train files before anything is written.
 *
 * @param {unknown} data { stations, trains } as read from the JSON files
 * @returns {z.infer<typeof referenceDataSchema>}
 * @throws {Error} listing every problem found, one per line
 */
function parseReferenceData(data) {
  const result = referenceDataSchema.safeParse(data);

  if (!result.success) {
    throw new Error(
      `Invalid reference data:\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}

module.exports = { parseReferenceData };
