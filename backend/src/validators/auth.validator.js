const { z } = require('zod');

const {
  code,
  email,
  existingPassword,
  name,
  newPassword,
  nid,
  phone,
} = require('./fields');

/**
 * The fields of a new account (BR-03).
 *
 * WHY strictObject: an unknown field is refused. Nobody can add "role": "ADMIN".
 */
const registerSchema = z.strictObject({
  name,
  email,
  phone,
  nid,
  password: newPassword,
});

const loginSchema = z.strictObject({
  phone,
  password: existingPassword,
});

const codeSchema = z.strictObject({ code });

module.exports = { codeSchema, loginSchema, registerSchema };
