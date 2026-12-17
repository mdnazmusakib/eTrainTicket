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

/** The login that bearer() uses. Every test user has their own row. */
const SESSION_ID = '00000000-0000-4000-8000-000000000001';

const createTestLogin = (uniqueText) => ({
  sessionId: SESSION_ID,
  tokenHash: `test-login-of-${uniqueText}`,
  expiresAt: new Date('2099-01-01T00:00:00Z'),
});

/**
 * Saves a user directly in the database, with an open login for bearer(). This
 * is faster than the real registration, and it can create any role.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {Partial<import('@prisma/client').User>} data
 */
function insertUser(prisma, data) {
  return prisma.user.create({
    data: {
      passwordHash: UNUSED_HASH,
      isVerified: true,
      refreshTokens: { create: createTestLogin(data.nid) },
      ...data,
    },
  });
}

/**
 * The access token of a logged-in user.
 *
 * @param {number} userId
 * @param {Date} now
 * @param {number} [tokenVersion] 0 is the version of a new user
 */
function createToken(userId, now, tokenVersion = 0) {
  const login = { userId, tokenVersion, sessionId: SESSION_ID };

  return createAccessToken(login, JWT_SECRET, now);
}

/**
 * The header of a logged-in user.
 *
 * @param {Parameters<typeof createToken>} login
 */
function bearer(...login) {
  return `Bearer ${createToken(...login)}`;
}

/**
 * Like bearer, but it also works after a password change, which ends all logins.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {number} userId
 * @param {Date} now
 */
async function newBearer(prisma, userId, now) {
  const { tokenVersion, nid } = await prisma.user.findUnique({
    where: { id: userId },
  });
  const login = { ...createTestLogin(nid), userId };
  await prisma.refreshToken.upsert({
    where: { tokenHash: login.tokenHash },
    create: login,
    update: {},
  });

  return bearer(userId, now, tokenVersion);
}

module.exports = { PEOPLE, bearer, createToken, insertUser, newBearer };
