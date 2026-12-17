const { migrate, use } = require('./owner');
const { giveRights } = require('./roles');
const { readOwnerUrl, runCommand } = require('./settings');

/**
 * Changes the online tables before a new version starts. GitHub runs it after a
 * merge into main (.github/workflows/deploy.yml). It adds no data.
 */
async function main() {
  const ownerUrl = readOwnerUrl();

  migrate(ownerUrl);
  // A new table needs the rights of the app user too.
  await use(ownerUrl, giveRights);
  console.log('\nDONE. The tables are up to date.');
}

runCommand(main);
