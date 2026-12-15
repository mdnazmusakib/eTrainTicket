const express = require('express');

const { NotFoundError } = require('../lib/errors');
const { validate } = require('../middleware/validate');
const { testPaymentSchema } = require('../validators/booking.validator');

/**
 * The server side of our test payment page. It plays the website of another
 * company, so it needs no login of ours. The number of the payment is a secret
 * that cannot be guessed.
 *
 * @param {object} services
 * @param {ReturnType<import('../adapters/payment/testGateway').createTestGateway>} services.paymentGateway
 * @param {ReturnType<import('../services/payment.service').createPaymentService>} services.paymentService
 * @returns {import('express').Router}
 */
function createTestGatewayRoutes({ paymentGateway, paymentService }) {
  const router = express.Router();
  const check = (answer) => {
    if (!answer) {
      throw new NotFoundError('There is no such payment.');
    }
    return answer;
  };

  router.get('/payments/:tranId', (req, res) => {
    res.json({ payment: check(paymentGateway.getPage(req.params.tranId)) });
  });

  router.post(
    '/payments/:tranId',
    validate(testPaymentSchema),
    async (req, res) => {
      const { tranId } = req.params;
      const returnUrl = check(paymentGateway.finish(tranId, req.body.action));

      // A real payment service sends a message to our server now. A message only
      // says "look at this payment", so this one line plays it.
      await paymentService.settle(tranId);
      res.json({ returnUrl });
    },
  );

  return router;
}

module.exports = { createTestGatewayRoutes };
