const { z } = require('zod');

const {
  NO_ADDRESS,
  createCompanyApi,
  getAddresses,
  toPaisa,
} = require('./companyApi');

/**
 * The code of shurjoPay -> what it means for us. A code that is not here is
 * PENDING: we ask again later, and never guess.
 *
 * WHY only the code counts: the sandbox also writes a "received amount" into a
 * payment that has failed (seen on 2026-12-15).
 */
const MEANINGS = Object.freeze({
  1000: 'PAID',
  1001: 'FAILED',
  // The documentation says 1002, but the sandbox sends 1061.
  1002: 'CANCELLED',
  1061: 'CANCELLED',
  // Not in the documentation: the page is open, and nobody has paid.
  1068: 'NOT_TRIED',
});

const loginAnswer = z.object({ token: z.string(), store_id: z.number() });
const sessionAnswer = z.object({
  checkout_url: z.url(),
  sp_order_id: z.string().min(1),
});
const orderAnswer = z.tuple([
  z.object({
    order_id: z.string().min(1),
    customer_order_id: z.string(),
    sp_code: z.coerce.string(),
    // Text like "916.5000", and null before somebody pays. The name really has
    // this spelling. WHY not "amount": that is only what we asked for.
    recived_amount: z
      .string()
      .regex(/^\d+\.\d+$/)
      .nullish(),
    currency: z.string(),
  }),
]);

const NAME = 'shurjoPay';

/**
 * The payment service shurjoPay (R10.1). Written after its documentation, and
 * checked with its real sandbox:
 * https://shurjopay.com.bd/frontend-developers/direct-integration-with-api
 *
 * It cannot close its page at our time, and it tells us nothing about risk.
 *
 * @param {object} needs
 * @param {string} needs.baseUrl the sandbox
 * @param {string} needs.username
 * @param {string} needs.password
 * @param {string} needs.prefix the first letters of its payment numbers
 * @param {string} needs.websiteUrl where shurjoPay sends the user back
 * @param {number} [needs.timeoutMs]
 * @returns {import('./testGateway').PaymentGateway}
 */
function createShurjopayGateway({
  baseUrl,
  username,
  password,
  prefix,
  websiteUrl,
  timeoutMs = 10_000,
}) {
  const { ask, check, checkPage } = createCompanyApi({
    company: NAME,
    baseUrl,
    domain: 'shurjopayment.com',
    timeoutMs,
  });
  const post = (path, body, token) =>
    ask(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });

  /**
   * A token works for 15 minutes. We ask for a new one each time, because a saved
   * one could end in the middle of a payment.
   */
  async function logIn() {
    const answer = await post('/api/get_token', { username, password });
    return check(loginAnswer, answer, answer?.message);
  }

  /** @type {import('./testGateway').PaymentGateway['createSession']} */
  async function createSession({ tranId, amountPaisa, customer, productName }) {
    const { token, store_id: storeId } = await logIn();
    const addresses = getAddresses(websiteUrl, tranId);

    const answer = await post(
      '/api/secret-pay',
      {
        prefix,
        token,
        store_id: storeId,
        // Also a failed payment comes back here.
        return_url: addresses.success,
        cancel_url: addresses.cancelled,
        order_id: tranId,
        amount: amountPaisa / 100,
        currency: 'BDT',
        customer_name: customer.name,
        customer_email: customer.email,
        customer_phone: customer.phone,
        customer_address: NO_ADDRESS.street,
        customer_city: NO_ADDRESS.city,
        customer_country: NO_ADDRESS.country,
        // "Optional" in the documentation, but the sandbox fails without it.
        client_ip: customer.ip,
        value1: productName,
      },
      token,
    );
    const session = check(sessionAnswer, answer, answer?.message);

    return {
      url: checkPage(session.checkout_url),
      reference: session.sp_order_id,
    };
  }

  /** @type {import('./testGateway').PaymentGateway['findResult']} */
  async function findResult({ reference }) {
    const { token } = await logIn();
    const answer = await post(
      '/api/verification',
      { order_id: reference },
      token,
    );
    const [order] = check(orderAnswer, answer, answer?.[0]?.message);
    const status = MEANINGS[order.sp_code] ?? 'PENDING';

    if (status !== 'PAID') {
      return { status };
    }
    // Without it, we get NaN. It is never equal to our price, so nobody gets a
    // ticket, and the log reports it.
    return {
      status,
      tranId: order.customer_order_id,
      valId: order.order_id,
      amountPaisa: toPaisa(order.recived_amount ?? NaN),
      currency: order.currency,
      isRisky: false,
    };
  }

  return { name: NAME, createSession, findResult };
}

module.exports = { createShurjopayGateway };
