/**
 * @typedef {object} Payout
 * @property {number} refundId the same number must never be paid twice
 * @property {import('@prisma/client').PaymentProvider} provider the company that took the money
 * @property {string} valId its number for the payment
 * @property {number} amountPaisa
 */

/**
 * Creates the simulated way to send money back (BR-41). No real money moves.
 *
 * WHY behind this small object: a real company needs a request over the internet.
 * Only this file changes then, and not the refund rules.
 *
 * @returns {{ payBack: (payout: Payout) => Promise<void> }} payBack throws when the company does not answer. Then we try again later.
 */
function createSimulatedRefund() {
  return {
    async payBack() {
      // A real company gets the number of its payment, and the amount.
    },
  };
}

module.exports = { createSimulatedRefund };
