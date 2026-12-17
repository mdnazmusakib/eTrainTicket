const { seedAdmin } = require('../../src/services/seedAdmin.service');
const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { generateTrips } = require('../../src/services/tripGeneration.service');
const { migrate, use } = require('./owner');
const { giveRights, prepareUsers } = require('./roles');
const {
  readAdminSettings,
  readOnlineSettings,
  runCommand,
} = require('./settings');

const stations = require('../../../data/stations.json');
const trains = require('../../../data/trains_updated.json');

/**
 * Makes the online database ready: users, tables, rights and the first data. It is
 * safe to run it again, for example after a new migration.
 */
async function main() {
  const { ownerUrl, appUrl, appPassword } = readOnlineSettings();
  // Before any work, so a missing setting stops the command at once.
  const admin = readAdminSettings(process.env);

  console.log('1. Users of the database ...');
  await use(ownerUrl, (prisma) => prepareUsers(prisma, appPassword));
  console.log('2. Tables ...');
  migrate(ownerUrl);
  console.log('3. Rights of the app user ...');
  await use(ownerUrl, giveRights);

  // As the user of the app: so we see at once if a right is missing.
  await use(appUrl, async (prisma) => {
    console.log('4. Stations and trains (about a minute) ...');
    const counts = await seedReferenceData(prisma, { stations, trains });
    console.log(`   ${counts.stations} stations, ${counts.trains} trains.`);
    const isNew = await seedAdmin(prisma, admin);
    console.log(isNew ? '   Admin created.' : '   The admin exists already.');
    console.log('5. Trips of the next days ...');
    const added = await generateTrips(prisma, new Date());
    console.log(`   ${added.trips} trips added.`);
  });

  console.log('\nDONE. Now run: npm run online:check');
}

runCommand(main);
