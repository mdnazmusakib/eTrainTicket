const express = require('express');

const { RATE_LIMITS } = require('../config/business');
const { createTicketController } = require('../controllers/ticket.controller');
const { createAuth } = require('../middleware/auth');
const { createRateLimit } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');
const { pnrSchema } = require('../validators/ticket.validator');

/**
 * "Is this ticket real?", for every logged-in role (R19.2). The /api/tickets
 * prefix is added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/ticket.service').createTicketService>} services.ticketService
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} services.rateLimiter
 * @returns {import('express').Router}
 */
function createTicketRoutes({ authService, ticketService, rateLimiter }) {
  const router = express.Router();
  const controller = createTicketController({ ticketService });
  const rateLimit = createRateLimit(rateLimiter);

  router.use(createAuth(authService));
  router.get(
    '/:pnr',
    // Before the check of the form, so also wrong numbers count.
    rateLimit(RATE_LIMITS.TICKET_CHECK),
    validate(pnrSchema, 'params'),
    controller.check,
  );

  return router;
}

module.exports = { createTicketRoutes };
