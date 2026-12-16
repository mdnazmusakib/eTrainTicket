const express = require('express');

const { RATE_LIMITS } = require('../config/business');
const {
  createCounterController,
} = require('../controllers/counter.controller');
const { createAuth } = require('../middleware/auth');
const { createRateLimit } = require('../middleware/rateLimit');
const { requireRole } = require('../middleware/requireRole');
const { validate } = require('../middleware/validate');
const {
  seatMapSchema,
  tripIdSchema,
} = require('../validators/booking.validator');
const {
  counterCancelSchema,
  counterTicketSchema,
  saleIdSchema,
  saleSchema,
  standingSaleSchema,
} = require('../validators/counter.validator');
const { tripSearchSchema } = require('../validators/travel.validator');

/**
 * The API of the ticket counter (R1.8, R1.9, R22.8). The /api/counter prefix is
 * added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/counter.service').createCounterService>} services.counterService
 * @param {ReturnType<import('../services/counterRefund.service').createCounterRefundService>} services.counterRefundService
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} services.rateLimiter
 * @param {ReturnType<import('../services/seatMap.service').createSeatMapService>} services.seatMapService
 * @param {ReturnType<import('../services/tripSearch.service').createTripSearchService>} services.tripSearchService
 * @returns {import('express').Router}
 */
function createCounterRoutes({ authService, rateLimiter, ...services }) {
  const router = express.Router();
  const controller = createCounterController(services);
  const rateLimit = createRateLimit(rateLimiter);

  // For every route of the counter, also for new ones.
  router.use(createAuth(authService), requireRole('COUNTER_STAFF'));

  router.get(
    '/trips',
    rateLimit(RATE_LIMITS.SEARCH),
    validate(tripSearchSchema, 'query'),
    controller.searchTrips,
  );
  router.get(
    '/trips/:tripId/seat-map',
    rateLimit(RATE_LIMITS.SEAT_MAP),
    validate(tripIdSchema, 'params'),
    validate(seatMapSchema, 'query'),
    controller.getSeatMap,
  );
  router.get('/sales', controller.listToday);
  router.post(
    '/sales',
    rateLimit(RATE_LIMITS.COUNTER_SALE),
    validate(saleSchema),
    controller.sell,
  );
  router.post(
    '/sales/standing',
    rateLimit(RATE_LIMITS.COUNTER_SALE),
    validate(standingSaleSchema),
    controller.sellStanding,
  );
  router.get(
    '/sales/:id',
    validate(saleIdSchema, 'params'),
    controller.getSale,
  );

  // WHY POST, also to find a ticket: addresses are written into logs, and an NID
  // must never be there (DB5). The limit stops guessing.
  const guessLimit = rateLimit(RATE_LIMITS.TICKET_CHECK);
  router.post(
    '/tickets/find',
    guessLimit,
    validate(counterTicketSchema),
    controller.findTicket,
  );
  router.post(
    '/tickets/cancel',
    guessLimit,
    validate(counterCancelSchema),
    controller.cancelTicket,
  );
  router.post(
    '/tickets/pay-refund',
    guessLimit,
    validate(counterTicketSchema),
    controller.payRefund,
  );

  return router;
}

module.exports = { createCounterRoutes };
