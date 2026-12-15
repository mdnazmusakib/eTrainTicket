const express = require('express');

const { RATE_LIMITS } = require('../config/business');
const { createTravelController } = require('../controllers/travel.controller');
const { createRateLimit } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');
const {
  coachClassSchema,
  trainNumberSchema,
  tripSearchSchema,
} = require('../validators/travel.validator');

/**
 * Stations, trains and the trip search. Everyone may use them, also without a
 * login. The /api prefix is added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/trainInfo.service').createTrainInfoService>} services.trainInfoService
 * @param {ReturnType<import('../services/tripSearch.service').createTripSearchService>} services.tripSearchService
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} services.rateLimiter
 * @returns {import('express').Router}
 */
function createTravelRoutes({
  trainInfoService,
  tripSearchService,
  rateLimiter,
}) {
  const router = express.Router();
  const controller = createTravelController({
    trainInfoService,
    tripSearchService,
  });
  const rateLimit = createRateLimit(rateLimiter);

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
    rateLimit(RATE_LIMITS.SEARCH),
    validate(tripSearchSchema, 'query'),
    controller.searchTrips,
  );

  return router;
}

module.exports = { createTravelRoutes };
