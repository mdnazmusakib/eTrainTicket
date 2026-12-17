const fs = require('node:fs');
const path = require('node:path');

const {
  chooseOldBackups,
  prepareFolder,
  toBackupName,
} = require('./backupFiles');
const { runPgTool, toPgEnv } = require('./pgTools');
const { readOnlineSettings, runCommand } = require('./settings');

/** Writes a line into backup.log too: Windows runs the backup when nobody looks. */
function log(folder, text) {
  console.log(text);
  fs.appendFileSync(
    path.join(folder, 'backup.log'),
    `${new Date().toISOString()} ${text}\n`,
  );
}

/**
 * Saves the online database into one file (DB6). Old backups go only after the new
 * one is complete.
 */
async function main() {
  const { ownerUrl, pgTools, backupFolder } = readOnlineSettings();
  prepareFolder(backupFolder);
  const file = path.join(backupFolder, toBackupName(new Date()));
  // WHY another name first: a backup that stops in the middle must never look like
  // a good one, or replace it.
  const unfinished = `${file}.part`;

  try {
    runPgTool(
      pgTools,
      'pg_dump',
      [
        '--format=custom',
        // Only our tables, not the ones that Supabase makes for itself.
        '--schema=public',
        '--no-owner',
        '--no-privileges',
        `--file=${unfinished}`,
      ],
      { env: toPgEnv(ownerUrl) },
    );
    const content = runPgTool(pgTools, 'pg_restore', ['--list', unfinished]);
    if (!content.includes('TABLE DATA public Booking')) {
      throw new Error('The backup has no bookings table.');
    }
    fs.renameSync(unfinished, file);
  } catch (error) {
    fs.rmSync(unfinished, { force: true });
    log(backupFolder, `FAILED: ${error.message}`);
    throw error;
  }

  const oldOnes = chooseOldBackups(fs.readdirSync(backupFolder));
  oldOnes.forEach((name) => fs.rmSync(path.join(backupFolder, name)));
  const kilobytes = Math.ceil(fs.statSync(file).size / 1024);
  log(
    backupFolder,
    `OK: ${path.basename(file)}, ${kilobytes} KB. Old backups deleted: ${oldOnes.length}.`,
  );
}

runCommand(main);
