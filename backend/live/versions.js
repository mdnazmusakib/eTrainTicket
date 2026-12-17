/** @param {string} url */
const ask = (url) =>
  fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });

/** Which commit runs on the server? @param {string} server */
async function findServerVersion(server) {
  const answer = await ask(`${server}/api/health/ready`);

  return answer.ok ? answer.headers.get('x-commit') : null;
}

/** Which commit is the website made from? @param {string} website */
async function findWebsiteVersion(website) {
  const answer = await ask(website);
  const page = await answer.text();

  return /<meta name="commit" content="([^"]*)"/.exec(page)?.[1] ?? null;
}

module.exports = { findServerVersion, findWebsiteVersion };
