const { randomUUID } = require('node:crypto');

/** "Pay, but the confirmation comes late": so much later. */
const SLOW_MS = 2 * 60_000;

/** A click on the test page -> the result. */
const RESULTS = Object.freeze({
  PAY: 'PAID',
  PAY_SLOWLY: 'PAID',
  FAIL: 'FAILED',
  CANCEL: 'CANCELLED',
});

/**
 * @typedef {object} PaymentResult what the payment service says about a payment
 * @property {'NOT_TRIED' | 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED'} status NOT_TRIED = the user has not tried to pay yet
 * @property {string} [tranId]
 * @property {string} [valId] the number of the payment service, only when paid
 * @property {number} [amountPaisa]
 * @property {string} [currency]
 * @property {boolean} [isRisky] the payment company says that the card may be stolen
 *
 * @typedef {object} PaymentGateway every payment service must look like this (AD-15)
 * @property {string} name for people
 * @property {(session: { tranId: string, amountPaisa: number, closesAt: Date, returnUrl: string, customer: { name: string, email: string, phone: string, ip: string }, productName: string }) => Promise<{ url: string, reference: string | null }>} createSession returns the address of the payment page, and the number that the company has given to this payment
 * @property {(payment: { tranId: string, reference: string | null }) => Promise<PaymentResult>} findResult
 */

/**
 * Our own payment service for development and tests. Nobody pays real money: the
 * page has buttons for every result.
 *
 * WHY only in memory: it plays another company, so it must not use our database.
 * After a restart it knows no payment any more, and says CANCELLED.
 *
 * @param {object} needs
 * @param {() => Date} needs.now
 * @param {boolean} needs.isProduction
 */
function createTestGateway({ now, isProduction }) {
  if (isProduction) {
    throw new Error(
      'The test payment page must never run in production: everybody could get tickets without money.',
    );
  }
  const sessions = new Map();

  /** @returns {PaymentResult['status']} */
  function getStatus({ result, resultAt, closesAt }) {
    if (result) {
      return now() >= resultAt ? result : 'PENDING';
    }
    return now() >= closesAt ? 'CANCELLED' : 'PENDING';
  }

  /** @type {PaymentGateway['createSession']} */
  async function createSession({ tranId, amountPaisa, closesAt, returnUrl }) {
    sessions.set(tranId, { tranId, amountPaisa, closesAt, returnUrl });
    return { url: `/test-payment/${tranId}`, reference: null };
  }

  /** @type {PaymentGateway['findResult']} */
  async function findResult({ tranId }) {
    const session = sessions.get(tranId);
    if (!session) {
      return { status: 'CANCELLED' };
    }
    const { amountPaisa, valId, result } = session;
    const status = getStatus(session);
    return {
      status: status === 'PENDING' && !result ? 'NOT_TRIED' : status,
      tranId,
      valId,
      amountPaisa,
      currency: 'BDT',
    };
  }

  /** What the test page shows, or null for an unknown payment. */
  function getPage(tranId) {
    const session = sessions.get(tranId);
    if (!session) {
      return null;
    }
    return {
      tranId,
      // The user has clicked. The page does not say that we hear it later.
      status: session.result ?? getStatus(session),
      amountPaisa: session.amountPaisa,
      remainingMs: Math.max(0, session.closesAt - now()),
    };
  }

  /**
   * A click on the test page. Only the first one counts, and only in time.
   *
   * @param {string} tranId
   * @param {keyof typeof RESULTS} action
   * @returns {string | null} where the browser goes, or null for an unknown payment
   */
  function finish(tranId, action) {
    const session = sessions.get(tranId);
    if (!session) {
      return null;
    }
    if (!session.result && now() < session.closesAt) {
      session.result = RESULTS[action];
      session.resultAt = new Date(
        now().getTime() + (action === 'PAY_SLOWLY' ? SLOW_MS : 0),
      );
      if (session.result === 'PAID') {
        session.valId = randomUUID();
      }
    }
    return session.returnUrl;
  }

  return {
    name: 'The test page',
    createSession,
    findResult,
    finish,
    getPage,
  };
}

module.exports = { RESULTS, createTestGateway };
