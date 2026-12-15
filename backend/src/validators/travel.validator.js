const { z } = require('zod');

const { COACH_CLASSES } = require('../domain/coachClasses');
const { text } = require('./fields');

const stationCode = text().regex(/^[A-Z]{3,4}$/, 'must be a station code');

const journey = {
  from: stationCode,
  to: stationCode,
  date: text().pipe(z.iso.date('must look like 2026-12-20')),
};
const isOtherStation = [
  ({ from, to }) => from !== to,
  { path: ['to'], message: 'must be another station' },
];

const tripSearchSchema = z.strictObject(journey).refine(...isOtherStation);

const coachClass = z.enum(Object.keys(COACH_CLASSES), 'must be a coach class');

const coachClassSchema = z.strictObject({ code: coachClass });

const recentSearchSchema = z
  .strictObject({
    ...journey,
    class: coachClass,
  })
  .refine(...isOtherStation);

const trainNumberSchema = z.strictObject({
  number: text().regex(/^[1-9]\d{0,4}$/, 'must be a train number'),
});

module.exports = {
  coachClass,
  coachClassSchema,
  isOtherStation,
  recentSearchSchema,
  stationCode,
  trainNumberSchema,
  tripSearchSchema,
};
