const { z } = require('zod');

const {
  MAX_EXTRA_COACHES,
  MAX_EXTRA_COACH_DAYS,
} = require('../config/business');
const { listDates } = require('../domain/extraCoaches');
const { idText } = require('./fields');
const { coachClass } = require('./travel.validator');

const day = z.iso
  .date('must be a date, for example 2026-12-20')
  .transform((text) => new Date(`${text}T00:00:00Z`));

const extraCoachSchema = z
  .strictObject({
    trainNumber: z
      .int('must be a train number')
      .min(1, 'must be a train number')
      .max(99_999, 'must be a train number'),
    class: coachClass,
    coachCount: z
      .int('must be a whole number')
      .min(1, 'must be at least 1')
      .max(MAX_EXTRA_COACHES, `must be at most ${MAX_EXTRA_COACHES}`),
    // Days on which the train leaves its first station.
    firstDate: day,
    lastDate: day,
  })
  .refine(({ firstDate, lastDate }) => firstDate <= lastDate, {
    path: ['lastDate'],
    message: 'must not be before the first day',
    abort: true,
  })
  .refine(
    ({ firstDate, lastDate }) =>
      listDates(firstDate, lastDate).length <= MAX_EXTRA_COACH_DAYS,
    {
      path: ['lastDate'],
      message: `must be at most ${MAX_EXTRA_COACH_DAYS} days, with the first one`,
    },
  );

const planIdSchema = z.strictObject({ id: idText });

module.exports = { extraCoachSchema, planIdSchema };
