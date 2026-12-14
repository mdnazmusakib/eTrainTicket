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
async function createUser(db, data) {
  try {
    return await db.user.create({ data, select: PUBLIC_FIELDS });
  } catch (error) {
    // P2002 is Prisma's code for "a unique index refused this row".
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const { index } = error.meta.driverAdapterError.cause.constraint;
      const field = UNIQUE_FIELDS[index];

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
 * The only function that reads the password hash. Never send its result to a user.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {string} phone
 * @returns {Promise<{ id: number, passwordHash: string } | null>}
 */
function findLoginByPhone(db, phone) {
  return db.user.findUnique({
    where: { phone },
    select: { id: true, passwordHash: true },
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
 * @param {import('@prisma/client').Prisma.TransactionClient} db
 * @param {number} id
 */
async function markVerified(db, id) {
  await db.user.update({ where: { id }, data: { isVerified: true } });
}

module.exports = {
  createUser,
  findLoginByPhone,
  findUser,
  hasAdmin,
  markVerified,
};
