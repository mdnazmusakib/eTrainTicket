const { RATE_LIMITS } = require('../src/config/business');

const TIMEOUT_MS = 70_000;
const MAX_LOGINS = 5 * RATE_LIMITS.LOGIN.limit;

/** WHY so long: a sleeping free server needs about a minute to wake up. */
const ask = (url, options) =>
  fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...options,
  });

/**
 * Looks at the live website like a visitor. It changes nothing.
 *
 * @param {{ website: string, server: string }} addresses
 * @returns {Promise<{ text: string, isGood: boolean }[]>}
 */
async function checkWebsite({ website, server }) {
  const results = [];
  const report = (text, isGood) => results.push({ text, isGood });
  const serverHost = new URL(server).host;

  const home = await ask(website);
  const page = await home.text();
  report('the website opens', home.ok && page.includes('id="root"'));

  const policy = home.headers.get('content-security-policy') ?? '';
  report(
    'the browser may only run our own scripts (CSP)',
    policy.includes("script-src 'self';") && !policy.includes('$'),
  );
  report(
    'the live line to the server is allowed (CSP)',
    policy.includes(`wss://${serverHost}`),
  );
  report(
    'search engines do not show the website',
    /noindex/.test(home.headers.get('x-robots-tag') ?? ''),
  );
  report(
    'other websites cannot put our pages into a frame',
    home.headers.get('x-frame-options') === 'DENY',
  );

  const login = await ask(`${website}/login`);
  report('a link to a page works', login.ok);
  // Otherwise an old open tab gets a page instead of a script (AD-99).
  const oldFile = await ask(`${website}/assets/old-file.js`);
  report('an old file is "not found"', oldFile.status === 404);

  const ready = await ask(`${website}/api/health/ready`);
  report('the website reaches the server and the database', ready.ok);
  const stations = await ask(`${website}/api/stations`);
  const list = stations.ok ? await stations.json() : null;
  report(
    'the stations come from the database',
    JSON.stringify(list).length > 1_000,
  );
  const bookings = await ask(`${website}/api/bookings`);
  report('a guest cannot see bookings', bookings.status === 401);
  const testPage = await ask(`${website}/api/test-gateway/x`);
  report('our own payment test page is off', testPage.status === 404);

  const openLine = (origin) =>
    ask(`${server}/socket.io/?EIO=4&transport=polling`, {
      headers: { Origin: origin },
    });
  const ours = await openLine(website);
  report('our website can open the live line', ours.ok);
  const other = await openLine('https://other.example.com');
  report('another website cannot open the live line', !other.ok);

  return results;
}

/**
 * Tries to go around the limit for logins with invented addresses (R15.2). Only for
 * our own website. It sends empty logins, so no account is touched, but afterwards
 * this computer cannot log in for a minute.
 *
 * @param {{ website: string, server: string }} addresses
 * @returns {Promise<{ text: string, isGood: boolean }[]>}
 */
async function checkLimits({ website, server }) {
  let count = 0;
  const sendLogin = async (address, headers = {}) => {
    count += 1;
    const { status } = await ask(`${address}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': `203.0.113.${count % 250}`,
        ...headers,
      },
      body: '{}',
    });
    return status;
  };
  const isStopped = async (address, headers) => {
    // WHY more than the limit: Render may have several doors, and each one has its
    // own address and so its own count.
    for (let turn = 0; turn < MAX_LOGINS; turn += 1) {
      if ((await sendLogin(address, headers)) === 429) {
        return true;
      }
    }
    return false;
  };

  const direct = await isStopped(server, { 'X-Origin-Secret': 'a-guess' });
  // The attacker is stopped now. Visitors of the website must not feel it.
  const visitor = await sendLogin(website);

  return [
    {
      text: 'invented addresses do not help an attacker at the server',
      isGood: direct,
    },
    {
      text: 'a visitor of the website is counted alone',
      isGood: visitor === 400,
    },
    {
      text: 'invented addresses do not help an attacker at the website',
      isGood: await isStopped(website),
    },
  ];
}

module.exports = { checkLimits, checkWebsite };
