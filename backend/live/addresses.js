/**
 * Reads the two public addresses from the command, or from the settings of GitHub.
 *
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ website: string, server: string }} without a path
 * @throws {Error} when one is missing or not encrypted
 */
function readAddresses(args, env) {
  const [website = env.LIVE_WEBSITE_URL, server = env.LIVE_SERVER_URL] =
    args.filter((arg) => !arg.startsWith('--'));

  return {
    website: toOrigin('website (Vercel)', website),
    server: toOrigin('server (Render)', server),
  };
}

/**
 * @param {string} name
 * @param {string} [address]
 */
function toOrigin(name, address) {
  if (!address || !URL.canParse(address)) {
    throw new Error(`The address of the ${name} is missing.`);
  }
  const { origin, protocol, hostname } = new URL(address);
  // Only the tests use this PC.
  if (protocol !== 'https:' && hostname !== '127.0.0.1') {
    throw new Error(`The address of the ${name} must start with https://.`);
  }

  return origin;
}

module.exports = { readAddresses };
