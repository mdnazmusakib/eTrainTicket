const { z } = require('zod');

const { phone, text } = require('./fields');

const searchSchema = z.strictObject({ phone });

const userIdSchema = z.strictObject({
  // At most 9 digits, so it always fits into the database column.
  id: text().regex(/^[1-9]\d{0,8}$/, 'must be a user number'),
});

// WHY no ADMIN: there is exactly one admin, created by the seed (R1.5).
const roleSchema = z.strictObject({
  role: z.enum(
    ['USER', 'ORGANIZER', 'COUNTER_STAFF', 'TTE'],
    'must be USER, ORGANIZER, COUNTER_STAFF or TTE',
  ),
});

module.exports = { roleSchema, searchSchema, userIdSchema };
