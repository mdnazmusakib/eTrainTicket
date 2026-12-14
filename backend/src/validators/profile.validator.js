const { z } = require('zod');

const {
  email,
  existingPassword,
  name,
  newPassword,
  phone,
} = require('./fields');

// Only the name changes without a code. "email" or "nid" here gives 400 (BR-36).
const nameSchema = z.strictObject({ name });

const emailSchema = z.strictObject({
  email,
  currentPassword: existingPassword,
});

const phoneSchema = z.strictObject({
  phone,
  currentPassword: existingPassword,
});

const passwordSchema = z.strictObject({
  currentPassword: existingPassword,
  newPassword,
});

module.exports = { emailSchema, nameSchema, passwordSchema, phoneSchema };
