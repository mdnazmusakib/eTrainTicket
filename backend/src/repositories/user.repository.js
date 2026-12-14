const { Prisma } = require('@prisma/client');

const { ConflictError } = require('../lib/errors');

/**
 * What the app may show about a user. WHY a list of allowed fields: a new
 * secret column is then hidden until someone adds it here on purpose.
 */
const PUBLIC_FIELDS = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isVerified: true,
};

/** Unique index in the database -> the field that it protects. */
const UNIQUE_FIELDS = {
  User_email_key: 'email',
  User_phone_key: 'phone',
  User_nid_key: 'nid',
};

/**
 * Runs a write, and turns "a unique index refused it" into a 409.
 *
 * @template T
 * @param {() => Promise<T>} write
 * @returns {Promise<T>}
 * @throws {ConflictError} when the email, phone or NID is already used
 */
async function withUniqueCheck(write) {
  try {
    return await write();
  } catch (error) {
    // P2002 is Prisma's code for "a unique index refused this row".
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const { index } = error.meta.driverAdapterError.cause.constraint;
      const field = UNIQUE_FIELDS[index];
      if (!field) {
        // Not a value that a user typed, for example a second admin.
        throw error;
      }

      throw new ConflictError(
        'ALREADY_REGISTERED',
        `This ${field} is already registered.`,
        { [field]: 'is already registered' },
      );
    }

    throw error;
  }
}

/**
 * Creates a user.
 *
 * WHY no "does it exist?" question first: two people can ask at the same
 * moment and both hear "no". The unique indexes are the only safe check (R1.2).
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {import('@prisma/client').Prisma.UserCreateInput} data
 * @returns {Promise<{ id: number, name: string, email: string, phone: string, role: string, isVerified: boolean }>}
 * @throws {ConflictError} when the email, phone or NID is already used
 */
function createUser(db, data) {
  return withUniqueCheck(() => db.user.create({ data, select: PUBLIC_FIELDS }));
}

/**
 * @param {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} db
 * @param {number} id
 * @param {import('@prisma/client').Prisma.UserUpdateInput} data
 * @throws {ConflictError} when the new email or phone is already used
 */
function updateUser(db, id, data) {
  return withUniqueCheck(() =>
    db.user.update({ where: { id }, data, select: PUBLIC_FIELDS }),
  );
}

/**
 * Reads the password hash. Never send its result to a user.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {string} phone
 * @returns {Promise<{ id: number, passwordHash: string, tokenVersion: number } | null>}
 */
function findLoginByPhone(db, phone) {
  return db.user.findUnique({
    where: { phone },
    select: { id: true, passwordHash: true, tokenVersion: true },
  });
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number} id
 */
function findUser(db, id) {
  return db.user.findUnique({ where: { id }, select: PUBLIC_FIELDS });
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @returns {Promise<boolean>}
 */
async function hasAdmin(db) {
  return (await db.user.count({ where: { role: 'ADMIN' } })) > 0;
}

/**
 * Reads the password hash. Never send its result to a user.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number} id
 * @returns {Promise<string | undefined>}
 */
async function findPasswordHash(db, id) {
  const user = await db.user.findUnique({
    where: { id },
    select: { passwordHash: true },
  });

  return user?.passwordHash;
}

/**
 * What the auth check needs on every request.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {{ userId: number, sessionId: string }} login
 * @returns null when the user is deleted or this login has ended
 */
function findTokenOwner(db, { userId, sessionId }) {
  return db.user.findFirst({
    where: { id: userId, refreshTokens: { some: { sessionId } } },
    select: { id: true, role: true, isVerified: true, tokenVersion: true },
  });
}

/**
 * Makes every token of a user invalid.
 *
 * @param {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} db
 * @param {number} id
 * @returns {Promise<number>} the new version
 */
async function raiseTokenVersion(db, id) {
  const { tokenVersion } = await db.user.update({
    where: { id },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });

  return tokenVersion;
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {'email' | 'phone'} field
 * @param {string} value
 * @returns {Promise<boolean>}
 */
async function isValueUsed(db, field, value) {
  return (await db.user.count({ where: { [field]: value } })) > 0;
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {string} phone
 */
function findUserByPhone(db, phone) {
  return db.user.findUnique({ where: { phone }, select: PUBLIC_FIELDS });
}

module.exports = {
  createUser,
  findLoginByPhone,
  findPasswordHash,
  findTokenOwner,
  findUser,
  findUserByPhone,
  hasAdmin,
  isValueUsed,
  raiseTokenVersion,
  updateUser,
};
