const express = require('express');

const { RATE_LIMITS } = require('../config/business');
const { createTteController } = require('../controllers/tte.controller');
const { createAuth } = require('../middleware/auth');
const { createRateLimit } = require('../middleware/rateLimit');
const { requireRole } = require('../middleware/requireRole');
const { validate } = require('../middleware/validate');
const { tripIdSchema } = require('../validators/booking.validator');
const {
  coachIdSchema,
  findTicketSchema,
  onBoardSchema,
  passengerIdSchema,
} = require('../validators/tte.validator');

/**
 * The API of the TTE (R1.10, R1.11, R1.12). The /api/tte prefix is added in app.js.
 *
 * @param {object} services
 * @returns {import('express').Router}
 */
function createTteRoutes({ authService, rateLimiter, tteService }) {
  const router = express.Router();
  const controller = createTteController({ tteService });
  const rateLimit = createRateLimit(rateLimiter);
  const checkTripId = validate(tripIdSchema, 'params');

  // For every route of the TTE, also for new ones.
  router.use(createAuth(authService), requireRole('TTE'));

  router.get('/cash', controller.listCash);
  router.get('/trips', controller.listTrips);
  router.get('/trips/:tripId', checkTripId, controller.getTrip);
  router.get(
    '/trips/:tripId/coaches/:coachId',
    validate(coachIdSchema, 'params'),
    controller.getCoach,
  );
  router.get(
    '/trips/:tripId/standing/:bookingId/seats',
    validate(passengerIdSchema, 'params'),
    controller.listFreeSeats,
  );
  // WHY POST, only to find a ticket: addresses are written into logs, and a PNR
  // or an NID must not be there. The limit stops guessing.
  router.post(
    '/trips/:tripId/tickets/find',
    rateLimit(RATE_LIMITS.TICKET_CHECK),
    checkTripId,
    validate(findTicketSchema),
    controller.findTickets,
  );
  router.post(
    '/trips/:tripId/upgrades',
    rateLimit(RATE_LIMITS.TTE),
    checkTripId,
    validate(onBoardSchema),
    controller.sellUpgrade,
  );

  return router;
}

module.exports = { createTteRoutes };
