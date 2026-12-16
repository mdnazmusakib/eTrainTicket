const { z } = require('zod');

const {
  MAX_EXTRA_COACHES,
  MAX_EXTRA_COACH_DAYS,
  MAX_HOLIDAY_COACHES,
  MAX_HOLIDAY_DAYS,
} = require('../config/business');
const { COACH_CLASSES } = require('../domain/coachClasses');
const { listDates } = require('../domain/extraCoaches');
const { idText } = require('./fields');
const {
  coachClass,
  stationCode,
  trainNumberSchema,
} = require('./travel.validator');

const day = z.iso
  .date('must be a date, for example 2026-12-20')
  .transform((text) => new Date(`${text}T00:00:00Z`));

/**
 * Checks the fields firstDate and lastDate together.
 *
 * @template {z.ZodObject} T
 * @param {T} schema
 * @param {number} maxDays with the first and the last day
 */
const withPeriod = (schema, maxDays) =>
  schema
    .refine(({ firstDate, lastDate }) => firstDate <= lastDate, {
      path: ['lastDate'],
      message: 'must not be before the first day',
      abort: true,
    })
    .refine(
      ({ firstDate, lastDate }) =>
        listDates(firstDate, lastDate).length <= maxDays,
      {
        path: ['lastDate'],
        message: `must be at most ${maxDays} days, with the first one`,
      },
    );

const trainNumber = z
  .int('must be a train number')
  .min(1, 'must be a train number')
  .max(99_999, 'must be a train number');

const extraCoachSchema = withPeriod(
  z.strictObject({
    trainNumber,
    class: coachClass,
    coachCount: z
      .int('must be a whole number')
      .min(1, 'must be at least 1')
      .max(MAX_EXTRA_COACHES, `must be at most ${MAX_EXTRA_COACHES}`),
    // Days on which the train leaves its first station.
    firstDate: day,
    lastDate: day,
  }),
  MAX_EXTRA_COACH_DAYS,
);

const planIdSchema = z.strictObject({ id: idText });

const startTime = z
  .string('must be a time, for example 08:30')
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time, for example 08:30');

const ENOUGH_STATIONS = 'must be at least 2 different stations';

const stationList = z
  .array(stationCode)
  .min(2, ENOUGH_STATIONS)
  .max(100, 'has too many stations')
  .refine((codes) => new Set(codes).size === codes.length, ENOUGH_STATIONS);

/** @param {RegExp} letters @param {string} language */
const trainName = (letters, language) =>
  z
    .string('must be a text')
    .trim()
    .min(2, 'must have at least 2 letters')
    .max(40, 'must have at most 40 letters')
    .regex(letters, `must be in ${language}`);

const holidayTrainSchema = withPeriod(
  z.strictObject({
    copyFrom: trainNumber,
    nameEn: trainName(/^[A-Za-z][A-Za-z0-9 .'-]*$/, 'English'),
    nameBn: trainName(
      /^\p{Script=Bengali}(?:[\p{Script=Bengali}0-9 .'-]|\u200C|\u200D)*$/u,
      'Bangla',
    ),
    startTime,
    stations: stationList,
    // For example { "SHOVAN": 6, "SNIGDHA": 2 }
    coaches: z
      .partialRecord(
        z.enum(Object.keys(COACH_CLASSES)),
        z.int().min(0).max(MAX_HOLIDAY_COACHES),
        'must have a number for each class',
      )
      .refine((counts) => {
        const sum = Object.values(counts).reduce((a, b) => a + b, 0);
        return sum >= 1 && sum <= MAX_HOLIDAY_COACHES;
      }, `must be 1 to ${MAX_HOLIDAY_COACHES} coaches, all classes together`),
    // Days on which the train leaves its first station.
    firstDate: day,
    lastDate: day,
  }),
  MAX_HOLIDAY_DAYS,
);

/** In the address: ?copyFrom=701&startTime=08:30&stations=CGP,DAC */
const holidayPreviewSchema = z.strictObject({
  copyFrom: trainNumberSchema.shape.number,
  startTime,
  stations: z
    .string(ENOUGH_STATIONS)
    .refine(
      (text) => stationList.safeParse(text.split(',')).success,
      ENOUGH_STATIONS,
    ),
});

const holidayNumberSchema = trainNumberSchema;

module.exports = {
  extraCoachSchema,
  holidayNumberSchema,
  holidayPreviewSchema,
  holidayTrainSchema,
  planIdSchema,
};
