const { createAccessToken } = require('../../src/lib/tokens');
const { JWT_SECRET } = require('./testApp');

/** Fictional users. Each has its own email, phone and NID. */
const PEOPLE = {
  RAHIM: {
    name: 'Rahim Uddin',
    email: 'rahim@example.com',
    phone: '01712345678',
    nid: '1234567890',
  },
  KARIM: {
    name: 'Karim Ahmed',
    email: 'karim@example.com',
    phone: '01812345678',
    nid: '1234567890123',
  },
};

/** Looks like a bcrypt hash, as the database demands. No password fits to it. */
const UNUSED_HASH = `$2b$12$${'x'.repeat(53)}`;

/**
 * Saves a user directly in the database. This is faster than the real
 * registration, and it can create any role.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {Partial<import('@prisma/client').User>} data
 */
function insertUser(prisma, data) {
  return prisma.user.create({
    data: { passwordHash: UNUSED_HASH, isVerified: true, ...data },
  });
}

/**
 * The header of a logged-in user.
 *
 * @param {number} id
 * @param {Date} now
 * @param {number} [tokenVersion] 0 is the version of a new user
 */
function bearer(id, now, tokenVersion = 0) {
  return `Bearer ${createAccessToken({ id, tokenVersion }, JWT_SECRET, now)}`;
}

module.exports = { PEOPLE, bearer, insertUser };
