const { z } = require('zod');

const { phone, text } = require('./fields');

const searchSchema = z.strictObject({ phone });

// At most 9 digits, so it always fits into the database column.
const idOf = (name) =>
  z.strictObject({
    id: text().regex(/^[1-9]\d{0,8}$/, `must be a ${name} number`),
  });
const userIdSchema = idOf('user');
const tripIdSchema = idOf('trip');

// WHY no ADMIN: there is exactly one admin, created by the seed (R1.5).
const roleSchema = z.strictObject({
  role: z.enum(
    ['USER', 'ORGANIZER', 'COUNTER_STAFF', 'TTE'],
    'must be USER, ORGANIZER, COUNTER_STAFF or TTE',
  ),
});

const tripSearchSchema = z.strictObject({
  // The day on which the train leaves its first station.
  date: z.iso.date('must be a date, for example 2026-12-20'),
  train: text().regex(/^[1-9]\d{0,4}$/, 'must be a train number'),
});

const tripCancelSchema = z.strictObject({
  // The passengers read it in an SMS, so it must say something, but not too much.
  reason: text()
    .trim()
    .min(5, 'must have at least 5 letters')
    .max(200, 'must have at most 200 letters'),
});

module.exports = {
  tripCancelSchema,
  tripIdSchema,
  tripSearchSchema,
  roleSchema,
  searchSchema,
  userIdSchema,
};
