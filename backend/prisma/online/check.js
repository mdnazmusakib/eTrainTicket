const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');

const { isOnPc } = require('../../src/lib/databaseConnection');
const { createPrismaClient } = require('../../src/lib/prisma');
const { judgeDataApi, toShortText } = require('./answers');
const { findApiUsers } = require('./roles');
const { readOnlineSettings, runCommand } = require('./settings');

/** PostgreSQL: "permission denied", or "must be owner". */
const NO_RIGHT = '42501';

/** A table with personal data. Nobody outside may read it. */
const SECRET_TABLE = 'User';

const FORBIDDEN = {
  'delete a table': 'DROP TABLE "Booking"',
  'change a table': 'ALTER TABLE "Booking" ADD COLUMN "attack" INTEGER',
  'empty a table': 'TRUNCATE "Booking" CASCADE',
  'make a new table': 'CREATE TABLE "Attack" (id INTEGER)',
  'read the list of the migrations': 'SELECT * FROM "_prisma_migrations"',
  'make a new user': 'CREATE ROLE etrain_attack',
};

class Rollback extends Error {}

/**
 * Tries a command, and takes it back in every case.
 *
 * @returns {Promise<'worked' | 'no right'>}
 */
async function attempt(prisma, sql) {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(sql);
      throw new Rollback();
    });
  } catch (error) {
    if (error instanceof Rollback) {
      return 'worked';
    }
    // Another error is no proof that the right is missing.
    if (JSON.stringify(error.meta ?? {}).includes(NO_RIGHT)) {
      return 'no right';
    }
    throw error;
  }
}

/** DB2: the user of the app can work with rows, and nothing else. */
async function checkRights(prisma, report) {
  const trains = await prisma.train.count();
  report(
    `the app user can read: ${trains} trains`,
    trains > 0 && (await prisma.user.count()) > 0,
  );
  report(
    'the app user can change a row',
    (await attempt(prisma, 'UPDATE "Train" SET "nameEn" = "nameEn"')) ===
      'worked',
  );
  for (const [action, sql] of Object.entries(FORBIDDEN)) {
    report(
      `the app user cannot ${action}`,
      (await attempt(prisma, sql)) === 'no right',
    );
  }

  const [{ zone }] = await prisma.$queryRaw`
    SELECT current_setting('timezone') AS zone`;
  report(`the time zone is UTC (it is ${zone})`, zone === 'UTC');
}

/**
 * Tries to connect with other rules for the encryption.
 *
 * @returns {Promise<string | null>} why it was refused; null = it worked
 */
async function findRefusal(databaseUrl, ssl) {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl, ssl }),
  });
  try {
    await prisma.$queryRaw`SELECT 1`;
    return null;
  } catch (error) {
    return toShortText(error.message);
  } finally {
    await prisma.$disconnect();
  }
}

/** DB4: only with encryption, and only with the real server. */
async function checkEncryption(appUrl, report) {
  // The connection with the certificate has worked already, in checkRights().
  const withoutEncryption = await findRefusal(appUrl, false);
  report(
    'a connection without encryption is refused',
    withoutEncryption !== null,
    withoutEncryption,
  );
  // WHY: without our certificate file, this computer must not trust the server.
  // If it does, nobody looks at the certificate.
  const withoutCertificate = await findRefusal(appUrl, {
    rejectUnauthorized: true,
  });
  report(
    'a server without the right certificate is refused',
    /certificate/i.test(withoutCertificate ?? ''),
    withoutCertificate,
  );
}

/** DB3: the public key of Supabase opens nothing. */
async function checkDataApi(prisma, { apiUrl, publicKey }, report) {
  for (const user of await findApiUsers(prisma)) {
    const [{ canRead }] = await prisma.$queryRaw`
      SELECT has_table_privilege(${user}, ${`"${SECRET_TABLE}"`}, 'SELECT') AS "canRead"`;
    report(`the Supabase user "${user}" cannot read the users`, !canRead);
  }

  const answer = await fetch(new URL(`/rest/v1/${SECRET_TABLE}`, apiUrl), {
    headers: { apikey: publicKey },
  }).catch(() => {
    throw new Error('The address in ONLINE_API_URL did not answer.');
  });
  const text = await answer.text();
  const result = judgeDataApi(answer.status, text);
  const reason = `${answer.status} ${toShortText(text)}`;
  if (result !== 'unclear') {
    report('the Data API gives no data', result === 'closed', reason);
    return;
  }
  console.log(`LOOK   the Data API gives no data now, but is it switched off?
       Answer: ${reason}
       Open Supabase > Integrations > Data API > Overview. "Enable Data API" must be off.
       If the answer is about the API key, look at ONLINE_PUBLIC_KEY.`);
}

/** Attacks our own online database. Every attack must fail. */
async function main() {
  const { appUrl, apiUrl, publicKey } = readOnlineSettings();
  let failures = 0;
  const report = (text, isGood, reason) => {
    failures += isGood ? 0 : 1;
    console.log(`${isGood ? 'OK    ' : 'WRONG '} ${text}`);
    if (reason) {
      console.log(`       Answer: ${reason}`);
    }
  };
  const prisma = createPrismaClient(appUrl);

  try {
    await checkRights(prisma, report);
    if (isOnPc(appUrl)) {
      console.log('NOT CHECKED: encryption and Data API (no online database).');
    } else {
      if (!apiUrl || !publicKey) {
        throw new Error(
          'ONLINE_API_URL and ONLINE_PUBLIC_KEY are missing in backend/.env.online.',
        );
      }
      await checkEncryption(appUrl, report);
      await checkDataApi(prisma, { apiUrl, publicKey }, report);
    }
  } finally {
    await prisma.$disconnect();
  }

  if (failures > 0) {
    throw new Error(`${failures} checks are wrong.`);
  }
  console.log('\nDONE. No attack worked. If a line starts with LOOK, read it.');
}

runCommand(main);
