const { z } = require('zod');

// The rules for one field each (BR-03). Several forms use them.

// bcrypt reads only the first 72 bytes. One Bangla letter is 3 bytes.
const MAX_PASSWORD_BYTES = 72;

const text = () =>
  z.string({
    error: ({ input }) =>
      input === undefined ? 'is required' : 'must be text',
  });

const fitsInBcrypt = [
  (password) => Buffer.byteLength(password) <= MAX_PASSWORD_BYTES,
  `is too long: at most ${MAX_PASSWORD_BYTES} bytes are allowed`,
];

const name = text().trim().min(1, 'is required').max(100, 'is too long');

const email = text()
  .trim()
  .toLowerCase()
  .max(254, 'is too long')
  .pipe(z.email('must look like name@example.com'));

const phone = text().regex(/^01[3-9]\d{8}$/, 'must look like 01712345678');

const nid = text().regex(
  /^(\d{10}|\d{13}|\d{17})$/,
  'must have 10, 13 or 17 digits',
);

const newPassword = text()
  .min(8, 'must have at least 8 characters')
  .refine(...fitsInBcrypt);

// No minimum here: a short password is simply a wrong one. The maximum stays,
// because bcrypt would ignore the extra characters and still say "correct".
const existingPassword = text()
  .min(1, 'is required')
  .refine(...fitsInBcrypt);

const code = text().regex(/^\d{6}$/, 'must have 6 digits');

module.exports = {
  code,
  email,
  existingPassword,
  name,
  newPassword,
  nid,
  phone,
  text,
};
