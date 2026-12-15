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
  holdSchema,
} = require('../validators/booking.validator');

/**
 * The bookings of the logged-in user (R3, R5). The /api/bookings prefix is added
 * in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/booking.service').createBookingService>} services.bookingService
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} services.rateLimiter
 * @returns {import('express').Router}
 */
function createBookingRoutes({ authService, bookingService, rateLimiter }) {
  const router = express.Router();
  const controller = createBookingController(bookingService);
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
  router.get('/:id', checkId, controller.get);
  router.post('/:id/payments', checkId, controller.startPayment);
  router.post('/:id/release', checkId, controller.release);

  return router;
}

module.exports = { createBookingRoutes };
