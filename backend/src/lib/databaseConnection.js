const fs = require('node:fs');
const path = require('node:path');

/**
 * The public certificate of Supabase. It is no secret: it only proves that we talk
 * to the real server. So it is in Git, and the online server has it too.
 */
const CERTIFICATE_FILE = path.join(
  __dirname,
  '../../prisma/online/supabase-ca.crt',
);

/**
 * WHY 7: Supabase allows 15 connections. During an update, the old and the new
 * server run together for a moment (2 x 7 = 14), and one is left for a backup.
 */
const MAX_ONLINE_CONNECTIONS = 7;

/** @param {string} databaseUrl */
function isOnPc(databaseUrl) {
  const { hostname } = new URL(databaseUrl);

  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

/** @param {string} file */
function readCertificate(file) {
  if (!fs.existsSync(file)) {
    throw new Error(
      'The certificate of the online database is missing. See docs/setup/online-database.md.',
    );
  }

  return fs.readFileSync(file, 'utf8');
}

/**
 * The connection settings for a database address.
 *
 * WHY the address decides, and not a setting: nobody can forget to switch the
 * encryption on (DB4). Only a database on this PC works without it.
 *
 * @param {string} databaseUrl
 * @param {string} [certificateFile]
 * @returns {import('pg').PoolConfig}
 * @throws {Error} when the certificate is missing
 */
function toConnection(databaseUrl, certificateFile = CERTIFICATE_FILE) {
  if (isOnPc(databaseUrl)) {
    return {
      connectionString: databaseUrl,
      // WHY: Prisma sends times in UTC, but does not say so. PostgreSQL then uses
      // the zone of its own settings. With Bangladesh time there, every saved time
      // would be 6 hours wrong. Online, the user of the app has this setting itself
      // (prisma/online/roles.js), because a pooler may ignore it here.
      options: '-c timezone=UTC',
    };
  }

  const url = new URL(databaseUrl);
  // WHY: "sslmode" in the address would silently replace the safe settings below.
  url.search = '';

  return {
    connectionString: url.href,
    ssl: { ca: readCertificate(certificateFile), rejectUnauthorized: true },
    max: MAX_ONLINE_CONNECTIONS,
  };
}

module.exports = { CERTIFICATE_FILE, isOnPc, toConnection };
