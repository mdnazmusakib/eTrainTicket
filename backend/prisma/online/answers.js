/** So a line fits into a normal terminal window. */
const MAX_LENGTH = 90;

/**
 * Makes one short line of an error or an answer.
 *
 * @param {string} text
 */
function toShortText(text) {
  // Prisma puts the reason of the database into: Message: `...`
  const reason = /Message: `([^`]*)`/.exec(text)?.[1] ?? text;

  return reason.replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH);
}

/**
 * What an answer of the Data API says about DB3.
 *
 * WHY "unclear": an error of the server (5xx) also gives no data, but maybe only for
 * now. Supabase gives PGRST002 when it has no table list to show. That fits to a Data
 * API that is off, and also to one that is on and has a problem.
 *
 * @param {number} status
 * @param {string} text
 * @returns {'closed' | 'open' | 'unclear'}
 */
function judgeDataApi(status, text) {
  if (status >= 200 && status < 300) {
    return 'open';
  }
  // A wrong key is refused too, but that proves nothing.
  if (/api key/i.test(text)) {
    return 'unclear';
  }

  return [401, 403, 404, 406].includes(status) ? 'closed' : 'unclear';
}

module.exports = { judgeDataApi, toShortText };
