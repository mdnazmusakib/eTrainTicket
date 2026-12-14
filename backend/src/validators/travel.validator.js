const { z } = require('zod');

const { text } = require('./fields');

const stationCode = text().regex(/^[A-Z]{3,4}$/, 'must be a station code');

const tripSearchSchema = z
  .strictObject({
    from: stationCode,
    to: stationCode,
    date: text().pipe(z.iso.date('must look like 2026-12-20')),
  })
  .refine(({ from, to }) => from !== to, {
    path: ['to'],
    message: 'must be another station',
  });

const trainNumberSchema = z.strictObject({
  number: text().regex(/^[1-9]\d{0,4}$/, 'must be a train number'),
});

module.exports = { trainNumberSchema, tripSearchSchema };
