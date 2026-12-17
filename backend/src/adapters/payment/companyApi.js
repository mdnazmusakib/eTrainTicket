const { NoAnswerError } = require('../../lib/errors');

/** The server in front says that the real one is down. 500 is not here: one strange request can cause it. */
const DOWN = [502, 503, 504];

/**
 * Asks the server of a payment company. Both companies need the same care, so it
 * is written once.
 *
 * WHY every problem is an error, and not "not paid": after a lost connection we
 * know nothing. The job asks again.
 *
 * @param {object} needs
 * @param {string} needs.company its name, for error messages
 * @param {string} needs.baseUrl
 * @param {string} needs.domain its payment page may also be on a subdomain of this
 * @param {number} needs.timeoutMs a user is waiting, so it must end
 */
function createCompanyApi({ company, baseUrl, domain, timeoutMs }) {
  /**
   * @param {string} path
   * @param {RequestInit} [options]
   * @returns {Promise<any>} the JSON answer
   * @throws {NoAnswerError} when the company is down or cannot be reached
   */
  async function ask(path, options) {
    const url = new URL(path, baseUrl);
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (DOWN.includes(response.status)) {
        throw new NoAnswerError(
          `${company} is out of order (status ${response.status}).`,
        );
      }
      if (!response.ok) {
        // Not the address: it can contain our password.
        throw new Error(`${company} answered with status ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      if (error.name === 'TimeoutError') {
        throw new NoAnswerError(
          `${company} did not answer in ${timeoutMs / 1000} seconds.`,
        );
      }
      // This is how fetch reports a problem with the network.
      if (error.name === 'TypeError') {
        throw new NoAnswerError(
          `${company} cannot be reached (${error.cause?.code ?? 'no connection'}).`,
        );
      }
      throw error;
    }
  }

  /**
   * @param {import('zod').ZodType} schema
   * @param {any} answer
   * @param {string} [reason] what the company says about the problem
   * @throws {Error} when the answer is not what we need
   */
  function check(schema, answer, reason = 'unknown answer') {
    const result = schema.safeParse(answer);
    if (!result.success) {
      throw new Error(`${company} did not accept our request: ${reason}`);
    }
    return result.data;
  }

  /** We send our users there, so it must really be a page of this company. */
  function checkPage(pageUrl) {
    const page = new URL(pageUrl);
    const api = new URL(baseUrl);
    const isTheirs =
      page.hostname === api.hostname || page.hostname.endsWith(`.${domain}`);

    // The same protocol: card numbers must never travel without HTTPS.
    if (!isTheirs || page.protocol !== api.protocol) {
      throw new Error(`This is not a safe page of ${company}.`);
    }
    return pageUrl;
  }

  return { ask, check, checkPage };
}

/** In a computer, 19.99 * 100 is 1998.9999999999998. So it must be rounded. */
const toPaisa = (taka) => Math.round(Number(taka) * 100);

/**
 * The companies want an address, but a train ticket has none and we never ask
 * the user for one. So these values are the same for everybody.
 */
const NO_ADDRESS = Object.freeze({
  street: 'Online ticket',
  city: 'Dhaka',
  postcode: '1000',
  country: 'Bangladesh',
});

/** Where a company sends the user, and its messages to our server. */
const getAddresses = (websiteUrl, tranId) => {
  const base = `${websiteUrl}/api/payments/${tranId}`;

  return {
    success: `${base}/return/success`,
    failed: `${base}/return/failed`,
    cancelled: `${base}/return/cancelled`,
    // Another server cannot reach "localhost". Then the job finds the money.
    message:
      new URL(websiteUrl).hostname === 'localhost' ? null : `${base}/message`,
  };
};

module.exports = { NO_ADDRESS, createCompanyApi, getAddresses, toPaisa };
