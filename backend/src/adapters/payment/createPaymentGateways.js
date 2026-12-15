const { createShurjopayGateway } = require('./shurjopay');
const { createSslcommerzGateway } = require('./sslcommerz');
const { createTestGateway } = require('./testGateway');

/**
 * All payment companies that the user can choose. The first one is the
 * suggestion. A company without settings is not offered.
 *
 * WHY here: nothing else in the project knows how a company works (AD-15). A new
 * company is one new file and one new line here.
 *
 * @param {object} needs
 * @param {ReturnType<import('../../config/env').readServerSettings>['payment']} needs.settings
 * @param {() => Date} needs.now
 * @param {boolean} needs.isProduction
 * @returns {Partial<Record<import('@prisma/client').PaymentProvider, import('./testGateway').PaymentGateway>>}
 * @throws {Error} when nobody could pay
 */
function createPaymentGateways({ settings, now, isProduction }) {
  const { sslcommerz, shurjopay, websiteUrl } = settings;
  // WHY two signs: if somebody forgets NODE_ENV on the server, everybody could
  // get tickets without money.
  const isOnline = isProduction || new URL(websiteUrl).hostname !== 'localhost';
  const gateways = {
    ...(sslcommerz && {
      SSLCOMMERZ: createSslcommerzGateway({ ...sslcommerz, websiteUrl }),
    }),
    ...(shurjopay && {
      SHURJOPAY: createShurjopayGateway({ ...shurjopay, websiteUrl }),
    }),
    // It gives tickets without money, so never on the internet.
    ...(!isOnline && { TEST: createTestGateway({ now, isProduction }) }),
  };

  if (Object.keys(gateways).length === 0) {
    throw new Error(
      'There is no payment company. See SSLCOMMERZ_ and SHURJOPAY_ in backend/.env.example.',
    );
  }
  return gateways;
}

module.exports = { createPaymentGateways };
