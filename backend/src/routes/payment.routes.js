const express = require('express');

const { NotFoundError } = require('../lib/errors');
const { validate } = require('../middleware/validate');
const { paymentNumberSchema } = require('../validators/booking.validator');

/** The user did not pay. All other words only mean "look at this payment". */
const GAVE_UP = ['failed', 'cancelled'];

/**
 * The companies to choose from, and the addresses that a company calls (R10.1,
 * R10.4). Nobody is logged in there: the number of the payment is a secret that cannot be guessed.
 *
 * WHY we read nothing else from the request: everybody can send "I have paid" to
 * these addresses. So our server always asks the payment company (AD-52).
 *
 * @param {object} services
 * @param {ReturnType<import('../services/payment.service').createPaymentService>} services.paymentService
 * @returns {import('express').Router}
 */
function createPaymentRoutes({ paymentService }) {
  const router = express.Router();
  const checkNumber = validate(paymentNumberSchema, 'params');

  router.get('/providers', (req, res) => {
    res.json(paymentService.listProviders());
  });

  // The browser of the user comes back. SSLCommerz sends it with POST, and 303
  // makes a normal GET of it, so a reload does not ask "send the form again?".
  router.all('/:tranId/return/:result', checkNumber, async (req, res) => {
    const { tranId, result } = req.params;
    const page = await paymentService.finishReturn(
      tranId,
      GAVE_UP.includes(result),
    );

    res.redirect(303, page ?? '/bookings');
  });

  // The server of the payment company sends a message (IPN). After an error, it
  // may send it again.
  router.post('/:tranId/message', checkNumber, async (req, res) => {
    if (!(await paymentService.receiveMessage(req.params.tranId))) {
      throw new NotFoundError('There is no such payment.');
    }
    res.json({ isReceived: true });
  });

  return router;
}

module.exports = { createPaymentRoutes };
