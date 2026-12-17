const { readAddresses } = require('./addresses');
const { checkLimits, checkWebsite } = require('./checks');

/**
 * Checks the live website after a deployment.
 *
 * Use: npm run live:check -- (website) (server) [--limits]
 */
async function main() {
  const args = process.argv.slice(2);
  const addresses = readAddresses(args, process.env);
  const results = await checkWebsite(addresses);
  if (args.includes('--limits')) {
    results.push(...(await checkLimits(addresses)));
  }

  for (const { text, isGood } of results) {
    console.log(`${isGood ? 'OK    ' : 'WRONG '} ${text}`);
  }
  const failures = results.filter(({ isGood }) => !isGood).length;
  if (failures > 0) {
    throw new Error(`${failures} checks are wrong.`);
  }
  console.log('\nDONE. The live website is as it should be.');
}

main().catch((error) => {
  console.error(`\nFAILED: ${error.message}`);
  process.exitCode = 1;
});
