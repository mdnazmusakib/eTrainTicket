// Beginner version. It works on a good day. Run it in the folder backend:
//   DATABASE_URL=... PG_DUMP=... BACKUP_FOLDER=... node ../docs/learn/36-online-database/beginner/backup.beginner.js
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const folder = process.env.BACKUP_FOLDER;
const today = new Date().toISOString().slice(0, 10);

// 1. Save the database.
execFileSync(process.env.PG_DUMP, [
  '--format=custom',
  `--file=${path.join(folder, `${today}.dump`)}`,
  process.env.DATABASE_URL,
]);

// 2. Delete everything that is older than 14 days.
const twoWeeksAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
for (const name of fs.readdirSync(folder)) {
  const file = path.join(folder, name);
  if (fs.statSync(file).mtimeMs < twoWeeksAgo) {
    fs.rmSync(file);
  }
}

console.log('Backup done');
