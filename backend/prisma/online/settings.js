const fs = require('node:fs');
const path = require('node:path');
const { z } = require('zod');

const { readAdminSettings } = require('../../src/config/env');
const {
  CERTIFICATE_FILE,
  isOnPc,
} = require('../../src/lib/databaseConnection');

const FILE = path.join(__dirname, '..', '..', '.env.online');

/** The user of the running app. It can only read and write rows (DB2). */
const APP_USER = 'etrain_app';

const schema = z.object({
  ONLINE_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Only letters and digits: other signs have a special meaning in an address.
  ONLINE_APP_PASSWORD: z.string().regex(/^[A-Za-z0-9]{20,}$/),
  // The public door of Supabase. The check command tries to open it.
  ONLINE_API_URL: z.url({ protocol: /^https$/ }).optional(),
  ONLINE_PUBLIC_KEY: z.string().min(1).optional(),
  // The programs of PostgreSQL 17, and where the backups go.
  ONLINE_PG_TOOLS: z.string().min(1).default('D:\\tools\\pgsql\\bin'),
  ONLINE_BACKUP_FOLDER: z.string().min(1).default('E:\\eTrainTicket\\backups'),
});

/**
 * The address for the user of the app. The pooler of Supabase needs the name of the
 * project after the name of the user: "postgres.abcd" becomes "etrain_app.abcd".
 *
 * @param {string} ownerUrl
 * @param {string} password
 */
function toAppUrl(ownerUrl, password) {
  const url = new URL(ownerUrl);
  url.username = url.username.replace(/^[^.]+/, APP_USER);
  url.password = password;

  return url.href;
}

/**
 * The address for the command "prisma migrate". It is another program, so it needs
 * the rules for the encryption in its own words.
 *
 * @param {string} ownerUrl
 * @param {string} [certificateFile]
 */
function toMigrationUrl(ownerUrl, certificateFile = CERTIFICATE_FILE) {
  if (isOnPc(ownerUrl)) {
    return ownerUrl;
  }
  const url = new URL(ownerUrl);
  url.search = new URLSearchParams({
    sslmode: 'require',
    sslaccept: 'strict',
    sslcert: certificateFile,
  }).toString();

  return url.href;
}

/**
 * Reads backend/.env.online. WHY an own file: the commands for the PC must never
 * touch the online database by accident.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ ownerUrl: string, appUrl: string, appPassword: string, apiUrl?: string, publicKey?: string, pgTools: string, backupFolder: string }}
 * @throws {Error} with the names of the wrong settings, never with the values
 */
function readOnlineSettings(env = process.env) {
  if (env === process.env && fs.existsSync(FILE)) {
    process.loadEnvFile(FILE);
  }
  const result = schema.safeParse(env);
  if (!result.success) {
    const names = new Set(result.error.issues.map(({ path: [name] }) => name));
    throw new Error(
      `These settings are missing or not correct in backend/.env.online: ${[...names].join(', ')}. See docs/setup/online-database.md.`,
    );
  }
  const { ONLINE_DATABASE_URL: ownerUrl, ONLINE_APP_PASSWORD: appPassword } =
    result.data;

  return {
    ownerUrl,
    appPassword,
    appUrl: toAppUrl(ownerUrl, appPassword),
    apiUrl: result.data.ONLINE_API_URL,
    publicKey: result.data.ONLINE_PUBLIC_KEY,
    pgTools: result.data.ONLINE_PG_TOOLS,
    backupFolder: result.data.ONLINE_BACKUP_FOLDER,
  };
}

/**
 * Only the address of the owner. WHY not all settings: GitHub changes the tables,
 * and it must know nothing more than it needs for this.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
function readOwnerUrl(env = process.env) {
  if (env === process.env && fs.existsSync(FILE)) {
    process.loadEnvFile(FILE);
  }
  const result = schema.shape.ONLINE_DATABASE_URL.safeParse(
    env.ONLINE_DATABASE_URL,
  );
  if (!result.success) {
    throw new Error('ONLINE_DATABASE_URL is missing or not correct.');
  }

  return result.data;
}

/**
 * Runs a command, and shows an error without passwords.
 *
 * @param {() => Promise<void>} main
 */
async function runCommand(main) {
  try {
    await main();
  } catch (error) {
    // Some errors of the database show the whole address.
    const text = String(error.message).replace(
      /(postgres(?:ql)?:\/\/)[^@\s]*@/g,
      '$1(hidden)@',
    );
    console.error(`\nFAILED: ${text}`);
    process.exitCode = 1;
  }
}

module.exports = {
  APP_USER,
  readAdminSettings,
  readOnlineSettings,
  readOwnerUrl,
  runCommand,
  toAppUrl,
  toMigrationUrl,
};
