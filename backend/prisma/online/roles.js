const crypto = require('node:crypto');

const { APP_USER } = require('./settings');

const ITERATIONS = 4096;

/**
 * The saved form of a password in PostgreSQL (SCRAM-SHA-256).
 *
 * WHY we make it here: Supabase writes "CREATE ROLE" commands into its log. With the
 * plain password in the command, it would be in the log too.
 *
 * @param {string} password only letters and digits
 * @param {Buffer} [salt]
 */
function toSavedPassword(password, salt = crypto.randomBytes(16)) {
  const key = crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
  const sign = (text) => crypto.createHmac('sha256', key).update(text).digest();
  const storedKey = crypto
    .createHash('sha256')
    .update(sign('Client Key'))
    .digest('base64');

  return `SCRAM-SHA-256$${ITERATIONS}:${salt.toString('base64')}$${storedKey}:${sign('Server Key').toString('base64')}`;
}

/** The users of the Data API of Supabase. Other databases do not have them. */
const API_USERS = ['anon', 'authenticated', 'service_role'];

/**
 * Runs before the migrations. It makes the user of the app, and says who gets which
 * rights on all tables that come later.
 *
 * @param {import('@prisma/client').PrismaClient} prisma as the owner of the tables
 * @param {string} password
 */
async function prepareUsers(prisma, password) {
  const run = (sql) => prisma.$executeRawUnsafe(sql);
  const [{ exists }] = await prisma.$queryRaw`
    SELECT EXISTS (SELECT FROM pg_roles WHERE rolname = ${APP_USER}) AS "exists"`;

  await run(
    `${exists ? 'ALTER' : 'CREATE'} ROLE ${APP_USER} LOGIN PASSWORD '${toSavedPassword(password)}'`,
  );
  // All times of the app are UTC (see databaseConnection.js).
  await run(`ALTER ROLE ${APP_USER} SET timezone TO 'UTC'`);
  // WHY take all away first: a right that somebody gave by mistake must not stay.
  // WHY one transaction: a running website never sees the moment in between.
  await prisma.$transaction([
    run(`REVOKE ALL ON SCHEMA public FROM ${APP_USER}`),
    run(`GRANT USAGE ON SCHEMA public TO ${APP_USER}`),
  ]);
  await run(`ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_USER}`);
  await run(`ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE ON SEQUENCES TO ${APP_USER}`);

  for (const user of await findApiUsers(prisma)) {
    for (const kind of ['TABLES', 'SEQUENCES', 'FUNCTIONS']) {
      await run(
        `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ${kind} FROM ${user}`,
      );
    }
  }
}

/**
 * Runs after the migrations, for the tables that are there already.
 *
 * @param {import('@prisma/client').PrismaClient} prisma as the owner of the tables
 */
async function giveRights(prisma) {
  const run = (sql) => prisma.$executeRawUnsafe(sql);

  // First take all away, like in prepareUsers().
  await prisma.$transaction([
    run(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${APP_USER}`),
    run(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_USER}`,
    ),
    // The list of the migrations is not for the app.
    run(`REVOKE ALL ON "_prisma_migrations" FROM ${APP_USER}`),
    run(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO ${APP_USER}`),
  ]);

  // A second lock behind the Data API that is switched off (DB3).
  for (const user of await findApiUsers(prisma)) {
    for (const kind of ['TABLES', 'SEQUENCES', 'FUNCTIONS']) {
      await run(`REVOKE ALL ON ALL ${kind} IN SCHEMA public FROM ${user}`);
    }
  }
}

/** @param {import('@prisma/client').PrismaClient} prisma */
async function findApiUsers(prisma) {
  const rows = await prisma.$queryRaw`
    SELECT rolname FROM pg_roles WHERE rolname = ANY(${API_USERS})`;

  return rows.map(({ rolname }) => rolname);
}

module.exports = { findApiUsers, giveRights, prepareUsers, toSavedPassword };
