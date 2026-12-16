const { z } = require('zod');

const {
  NO_ADDRESS,
  createCompanyApi,
  getAddresses,
  toPaisa,
} = require('./companyApi');
const { logger } = require('../../lib/logger');

/** The documentation v4 allows 50 characters for a name and an email address. */
const MAX_LENGTH = 50;

/**
 * What SSLCommerz says about one try -> what it means for us. A word that is not
 * here is PENDING: we ask again later, and never guess.
 */
const MEANINGS = Object.freeze({
  VALID: 'PAID',
  VALIDATED: 'PAID',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'CANCELLED',
  UNATTEMPTED: 'NOT_TRIED',
});
const toMeaning = ({ status }) => MEANINGS[status] ?? 'PENDING';

const sessionAnswer = z.object({
  status: z.literal('SUCCESS'),
  GatewayPageURL: z.url(),
  sessionkey: z.string().nullish(),
});
const queryAnswer = z.object({
  APIConnect: z.literal('DONE'),
  element: z
    .array(z.object({ status: z.string(), val_id: z.string().nullish() }))
    .nullish(),
});
const moneyAnswer = z.object({
  status: z.enum(['VALID', 'VALIDATED']),
  tran_id: z.string(),
  val_id: z.string().min(1),
  // Text like "916.50". "amount" is another field: it can be changed by a
  // discount or by another currency.
  currency_amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currency_type: z.string(),
  risk_level: z.coerce.string(),
});

const toReason = (answer) =>
  answer?.failedreason || answer?.APIConnect || answer?.status;

const NAME = 'SSLCommerz';

/**
 * The payment service SSLCommerz (R10.1). Written after its documentation v4:
 * https://developer.sslcommerz.com/doc/v4/
 *
 * WHY no word about the closing time: SSLCommerz has no setting for it. Money
 * that comes too late is handled by the payment service of ours (BR-15).
 *
 * @param {object} needs
 * @param {string} needs.baseUrl the sandbox
 * @param {string} needs.storeId
 * @param {string} needs.storePassword
 * @param {string} needs.websiteUrl where SSLCommerz sends the user back
 * @param {number} [needs.timeoutMs]
 * @returns {import('./testGateway').PaymentGateway}
 */
function createSslcommerzGateway({
  baseUrl,
  storeId,
  storePassword,
  websiteUrl,
  timeoutMs = 10_000,
}) {
  const store = { store_id: storeId, store_passwd: storePassword };

  const { ask, check, checkPage } = createCompanyApi({
    company: NAME,
    baseUrl,
    domain: 'sslcommerz.com',
    timeoutMs,
  });

  const askValidator = (file, query) =>
    ask(
      `/validator/api/${file}?${new URLSearchParams({ ...query, ...store, format: 'json' })}`,
    );

  /** @type {import('./testGateway').PaymentGateway['createSession']} */
  async function createSession({ tranId, amountPaisa, customer, productName }) {
    const addresses = getAddresses(websiteUrl, tranId);
    const form = {
      ...store,
      success_url: addresses.success,
      fail_url: addresses.failed,
      cancel_url: addresses.cancelled,
      ...(addresses.message && { ipn_url: addresses.message }),
      tran_id: tranId,
      total_amount: (amountPaisa / 100).toFixed(2),
      currency: 'BDT',
      cus_name: customer.name.slice(0, MAX_LENGTH),
      // Half an email address could belong to somebody else.
      cus_email:
        customer.email.length <= MAX_LENGTH
          ? customer.email
          : 'no-email@example.com',
      cus_phone: customer.phone,
      cus_add1: NO_ADDRESS.street,
      cus_city: NO_ADDRESS.city,
      cus_postcode: NO_ADDRESS.postcode,
      cus_country: NO_ADDRESS.country,
      product_name: productName,
      product_category: 'train ticket',
      product_profile: 'non-physical-goods',
      shipping_method: 'NO',
      emi_option: '0',
    };
    const answer = await ask('/gwprocess/v4/api.php', {
      method: 'POST',
      body: new URLSearchParams(form),
    });
    const session = check(sessionAnswer, answer, toReason(answer));

    return {
      url: checkPage(session.GatewayPageURL),
      reference: session.sessionkey ?? null,
    };
  }

  /**
   * One payment can have many tries, for example a card that fails and then
   * another one that works.
   *
   * @type {import('./testGateway').PaymentGateway['findResult']}
   */
  async function findResult({ tranId }) {
    const answer = await askValidator('merchantTransIDvalidationAPI.php', {
      tran_id: tranId,
    });
    const tries = check(queryAnswer, answer, toReason(answer)).element ?? [];
    const paid = tries.filter((one) => toMeaning(one) === 'PAID');

    if (paid.length === 0) {
      if (tries.some((one) => toMeaning(one) === 'PENDING')) {
        return { status: 'PENDING' };
      }
      return { status: tries.length ? toMeaning(tries.at(-1)) : 'NOT_TRIED' };
    }
    if (paid.length > 1) {
      logger.error(
        `Payment ${tranId} was paid ${paid.length} times. Only one of them is in our database.`,
      );
    }

    // The documentation: every successful payment must be validated.
    const proof = await askValidator('validationserverAPI.php', {
      val_id: paid[0].val_id,
    });
    const money = check(moneyAnswer, proof, toReason(proof));
    return {
      status: 'PAID',
      tranId: money.tran_id,
      valId: money.val_id,
      amountPaisa: toPaisa(money.currency_amount),
      currency: money.currency_type,
      isRisky: money.risk_level !== '0',
    };
  }

  return { name: NAME, createSession, findResult };
}

module.exports = { createSslcommerzGateway };
