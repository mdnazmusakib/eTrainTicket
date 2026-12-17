const { setTimeout: sleep } = require('node:timers/promises');

const { readAddresses } = require('./addresses');
const { findServerVersion, findWebsiteVersion } = require('./versions');

const PAUSE_MS = 10_000;
/** Render needs some minutes to build, and gives up after 15. */
const MAX_WAIT_MS = 20 * 60_000;

/**
 * Waits until the new version is online. WHY: "Render has started to build" does not
 * mean that the new version works.
 *
 * Use: node live/waitForVersion.js server|website (commit)
 */
async function main() {
  const [part, commit] = process.argv.slice(2);
  const find = { server: findServerVersion, website: findWebsiteVersion }[part];
  if (!find || !commit) {
    throw new Error('Use: waitForVersion.js server|website (commit)');
  }
  const address = readAddresses([], process.env)[part];
  const end = Date.now() + MAX_WAIT_MS;

  while (Date.now() < end) {
    // While a new version starts, an error is normal.
    const version = await find(address).catch(() => null);
    if (version === commit) {
      console.log(`The new version of the ${part} is online.`);
      return;
    }
    console.log(`Waiting for the ${part} (now: ${version ?? 'no answer'}) ...`);
    await sleep(PAUSE_MS);
  }
  throw new Error(`The new version of the ${part} did not come online.`);
}

main().catch((error) => {
  console.error(`FAILED: ${error.message}`);
  process.exitCode = 1;
});
