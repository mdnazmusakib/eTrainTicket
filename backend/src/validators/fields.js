const { z } = require('zod');

// The rules for one field each (BR-03). Several forms use them.

// bcrypt reads only the first 72 bytes. One Bangla letter is 3 bytes.
const MAX_PASSWORD_BYTES = 72;

/** Every text that somebody can send. */
const text = () =>
  z
    .string({
      error: ({ input }) =>
        input === undefined ? 'is required' : 'must be text',
    })
    // PostgreSQL cannot save this invisible sign. Without the rule, the answer
    // would be 500. It is here, so no field can forget it.
    .refine((value) => !value.includes('\0'), 'has a sign that is not allowed');

const fitsInBcrypt = [
  (password) => Buffer.byteLength(password) <= MAX_PASSWORD_BYTES,
  `is too long: at most ${MAX_PASSWORD_BYTES} bytes are allowed`,
];

// WHY so strict: names appear in emails and later on tickets. Without this rule,
// someone could write a whole message or a link into the name.
// \p{L} and \p{M} are letters and their signs in every language, also Bangla.
// \u200C and \u200D are invisible signs that some Bangla letters need.
const NAME_SIGNS = /^(?:[\p{L}\p{M} .'-]|\u200C|\u200D)*$/u;
const ANY_LETTER = /\p{L}/u;

const name = text()
  .trim()
  .min(1, 'is required')
  .max(100, 'is too long')
  // WHY two simple patterns: one pattern for both would be very slow on a long
  // text, and an attacker could stop the server with it.
  .regex(NAME_SIGNS, "may have only letters, spaces and . ' -")
  .regex(ANY_LETTER, 'must have a letter');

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

// The largest number that fits into an INTEGER column. A larger one would make
// the database fail, and the user would see 500 and not 400.
const MAX_ID = 2_147_483_647;

const id = z.int('must be a whole number').min(1).max(MAX_ID);

/** An id in a web address. */
const idText = text()
  .regex(/^[1-9]\d{0,9}$/, 'must be a number')
  .refine((value) => Number(value) <= MAX_ID, 'must be a number');

const code = text().regex(/^\d{6}$/, 'must have 6 digits');

module.exports = {
  code,
  email,
  existingPassword,
  id,
  idText,
  name,
  newPassword,
  nid,
  phone,
  text,
};
