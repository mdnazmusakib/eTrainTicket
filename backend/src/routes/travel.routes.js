const express = require('express');

const { RATE_LIMITS } = require('../config/business');
const { createTravelController } = require('../controllers/travel.controller');
const { createAuth } = require('../middleware/auth');
const { createRateLimit } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');
const {
  seatMapSchema,
  tripIdSchema,
} = require('../validators/booking.validator');
const {
  coachClassSchema,
  trainNumberSchema,
  tripSearchSchema,
} = require('../validators/travel.validator');

/**
 * Stations, trains and trips. Everyone may see stations and trains. The trip
 * search and the seat map need a login (Sakib, 2026-12-15). The /api prefix is
 * added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/seatMap.service').createSeatMapService>} services.seatMapService
 * @param {ReturnType<import('../services/trainInfo.service').createTrainInfoService>} services.trainInfoService
 * @param {ReturnType<import('../services/tripSearch.service').createTripSearchService>} services.tripSearchService
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} services.rateLimiter
 * @returns {import('express').Router}
 */
function createTravelRoutes({
  authService,
  seatMapService,
  trainInfoService,
  tripSearchService,
  rateLimiter,
}) {
  const router = express.Router();
  const controller = createTravelController({
    seatMapService,
    trainInfoService,
    tripSearchService,
  });
  const rateLimit = createRateLimit(rateLimiter);
  const auth = createAuth(authService);

  router.get('/stations', controller.listStations);
  router.get('/coach-classes', controller.listCoachClasses);
  router.get(
    '/coach-classes/:code/layout',
    validate(coachClassSchema, 'params'),
    controller.getSeatLayout,
  );
  router.get('/trains', controller.listTrains);
  router.get(
    '/trains/:number',
    validate(trainNumberSchema, 'params'),
    controller.getTrain,
  );
  router.get(
    '/trips',
    auth,
    rateLimit(RATE_LIMITS.SEARCH),
    validate(tripSearchSchema, 'query'),
    controller.searchTrips,
  );
  router.get(
    '/trips/:tripId/seat-map',
    auth,
    rateLimit(RATE_LIMITS.SEAT_MAP),
    validate(tripIdSchema, 'params'),
    validate(seatMapSchema, 'query'),
    controller.getSeatMap,
  );

  return router;
}

module.exports = { createTravelRoutes };
