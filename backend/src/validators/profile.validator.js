const { z } = require('zod');

const {
  email,
  existingPassword,
  idText,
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

/** "after" = the last email that the page already has. */
const emailListSchema = z.strictObject({ after: idText.optional() });

module.exports = {
  emailListSchema,
  emailSchema,
  nameSchema,
  passwordSchema,
  phoneSchema,
};
