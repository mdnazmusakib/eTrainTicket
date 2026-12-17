const { spawnSync } = require('node:child_process');
const path = require('node:path');

const {
  CERTIFICATE_FILE,
  isOnPc,
} = require('../../src/lib/databaseConnection');

/**
 * Runs a program of PostgreSQL, for example pg_dump.
 *
 * @param {string} folder where the programs are
 * @param {string} name
 * @param {string[]} args never a password: other programs can see the arguments
 * @param {{ env?: object, stdio?: 'ignore' }} [options]
 * @returns {string} what the program has written
 * @throws {Error} when it is missing, or did not work
 */
function runPgTool(folder, name, args, { env = {}, stdio = 'pipe' } = {}) {
  const { error, status, stdout, stderr } = spawnSync(
    path.join(folder, name),
    args,
    {
      env: { ...process.env, ...env },
      encoding: 'utf8',
      maxBuffer: 50_000_000,
      stdio,
    },
  );
  if (error) {
    throw new Error(
      `${name} was not found in ${folder}. See docs/setup/online-database.md.`,
    );
  }
  if (status !== 0) {
    throw new Error(`${name} did not work: ${stderr?.trim() ?? status}`);
  }

  return stdout ?? '';
}

/**
 * The address in the words of these programs. They read it from the environment.
 *
 * @param {string} databaseUrl
 * @param {string} [certificateFile]
 */
function toPgEnv(databaseUrl, certificateFile = CERTIFICATE_FILE) {
  const { hostname, port, username, password, pathname } = new URL(databaseUrl);

  return {
    PGHOST: hostname,
    PGPORT: port || '5432',
    PGUSER: decodeURIComponent(username),
    PGPASSWORD: decodeURIComponent(password),
    PGDATABASE: pathname.slice(1),
    ...(!isOnPc(databaseUrl) && {
      // Encrypted, and only with the real server (DB4).
      PGSSLMODE: 'verify-full',
      PGSSLROOTCERT: certificateFile,
    }),
  };
}

module.exports = { runPgTool, toPgEnv };
