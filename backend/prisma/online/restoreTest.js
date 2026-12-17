const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createPrismaClient } = require('../../src/lib/prisma');
const { chooseBackups } = require('./backupFiles');
const { runPgTool } = require('./pgTools');
const { readOnlineSettings, runCommand } = require('./settings');

/** Not 5432: there is the normal PostgreSQL of this PC. */
const PORT = '5599';
const URL_OF_COPY = `postgresql://postgres@127.0.0.1:${PORT}/postgres`;
const MIGRATIONS = path.join(__dirname, '..', 'migrations');

/** Looks into the restored database. */
async function checkCopy() {
  const prisma = createPrismaClient(URL_OF_COPY);
  try {
    const counts = {
      trains: await prisma.train.count(),
      trips: await prisma.trip.count(),
      users: await prisma.user.count(),
      bookings: await prisma.booking.count(),
    };
    console.log('In the restored database:', counts);

    const [{ done }] = await prisma.$queryRaw`
      SELECT count(*)::int AS done FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL`;
    const all = fs
      .readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory()).length;
    if (!counts.trains || !counts.trips || !counts.users || done !== all) {
      throw new Error(
        `The restored database is not complete (${done} of ${all} migrations).`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Puts the newest backup into a new, empty PostgreSQL server, looks at it, and
 * deletes this server again. WHY: a backup that nobody has ever restored is only a
 * hope (DB6). It never touches another database.
 */
async function main() {
  const { pgTools, backupFolder } = readOnlineSettings();
  const newest = chooseBackups(
    fs.existsSync(backupFolder) ? fs.readdirSync(backupFolder) : [],
  ).at(-1);
  if (!newest) {
    throw new Error(
      `There is no backup in ${backupFolder}. Run: npm run online:backup`,
    );
  }
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'etrain-restore-'));
  const data = path.join(folder, 'data');
  const run = (name, args, options) => runPgTool(pgTools, name, args, options);
  let isRunning = false;

  try {
    console.log(`Restoring ${newest} into a new, empty server ...`);
    run('initdb', [
      `--pgdata=${data}`,
      '--username=postgres',
      // Only this PC can reach it, and only for some seconds.
      '--auth=trust',
      '--encoding=UTF8',
      '--no-locale',
    ]);
    run(
      'pg_ctl',
      [
        'start',
        '--wait',
        `--pgdata=${data}`,
        `--log=${path.join(folder, 'server.log')}`,
        `--options=-p ${PORT} -h 127.0.0.1`,
      ],
      // WHY: the server keeps running, so we would wait for its output for ever.
      { stdio: 'ignore' },
    );
    isRunning = true;
    run('pg_restore', [
      '--exit-on-error',
      // The new server has an empty "public" already. The backup brings its own.
      '--clean',
      '--if-exists',
      '--no-owner',
      `--dbname=${URL_OF_COPY}`,
      path.join(backupFolder, newest),
    ]);
    await checkCopy();
  } finally {
    if (isRunning) {
      run('pg_ctl', ['stop', '--wait', '--mode=fast', `--pgdata=${data}`]);
    }
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  }
  console.log('\nDONE. The backup works.');
}

runCommand(main);
