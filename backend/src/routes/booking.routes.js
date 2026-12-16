const express = require('express');

const { RATE_LIMITS } = require('../config/business');
const {
  createBookingController,
} = require('../controllers/booking.controller');
const { createAuth } = require('../middleware/auth');
const { createRateLimit } = require('../middleware/rateLimit');
const { requireVerified } = require('../middleware/requireVerified');
const { validate } = require('../middleware/validate');
const {
  bookingIdSchema,
  cancelSchema,
  holdSchema,
  idempotencyKeySchema,
  pastSchema,
  paymentSchema,
  standingSchema,
} = require('../validators/booking.validator');
const { feedbackSchema } = require('../validators/feedback.validator');

/**
 * The bookings of the logged-in user (R3, R5). The /api/bookings prefix is added
 * in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/booking.service').createBookingService>} services.bookingService
 * @param {ReturnType<import('../services/feedback.service').createFeedbackService>} services.feedbackService
 * @param {ReturnType<import('../services/payment.service').createPaymentService>} services.paymentService
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} services.rateLimiter
 * @param {ReturnType<import('../services/refund.service').createRefundService>} services.refundService
 * @returns {import('express').Router}
 */
function createBookingRoutes({
  authService,
  bookingService,
  feedbackService,
  paymentService,
  rateLimiter,
  refundService,
  seatUpgradeService,
}) {
  const router = express.Router();
  const controller = createBookingController({
    bookingService,
    feedbackService,
    paymentService,
    refundService,
    seatUpgradeService,
  });
  const rateLimit = createRateLimit(rateLimiter);
  const checkId = validate(bookingIdSchema, 'params');

  router.use(createAuth(authService));

  router.get('/', controller.list);
  router.post(
    '/',
    requireVerified,
    rateLimit(RATE_LIMITS.HOLD),
    validate(holdSchema),
    controller.hold,
  );
  router.post(
    '/standing',
    requireVerified,
    rateLimit(RATE_LIMITS.HOLD),
    validate(standingSchema),
    controller.holdStanding,
  );
  // Before "/:id", because "past" would be read as an id.
  router.get('/past', validate(pastSchema, 'query'), controller.listPast);
  router.get('/:id', checkId, controller.get);
  router.post(
    '/:id/payments',
    rateLimit(RATE_LIMITS.PAYMENT),
    checkId,
    validate(idempotencyKeySchema, 'headers'),
    validate(paymentSchema),
    controller.startPayment,
  );
  router.post('/:id/release', checkId, controller.release);
  // From a standing ticket to a seat, while the train is running (R8.5, R8.6).
  router.get('/:id/upgrade', checkId, controller.getUpgrade);
  router.post(
    '/:id/upgrade',
    rateLimit(RATE_LIMITS.HOLD),
    checkId,
    controller.holdUpgrade,
  );
  router.post('/:id/upgrade/release', checkId, controller.releaseUpgrade);
  router.post(
    '/:id/upgrade/payments',
    rateLimit(RATE_LIMITS.PAYMENT),
    checkId,
    validate(idempotencyKeySchema, 'headers'),
    validate(paymentSchema),
    controller.payUpgrade,
  );
  // A paid ticket: first the code by SMS, and then the cancellation (R22.12).
  router.post('/:id/cancel/code', checkId, controller.requestCancelCode);
  router.post(
    '/:id/cancel',
    checkId,
    validate(cancelSchema),
    controller.cancel,
  );
  router.post(
    '/:id/feedback',
    checkId,
    validate(feedbackSchema),
    controller.sendFeedback,
  );

  return router;
}

module.exports = { createBookingRoutes };
