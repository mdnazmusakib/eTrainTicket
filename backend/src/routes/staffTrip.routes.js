const express = require('express');

const {
  createStaffTripController,
} = require('../controllers/staffTrip.controller');
const { validate } = require('../middleware/validate');
const {
  tripCancelSchema,
  tripIdSchema,
  tripSearchSchema,
} = require('../validators/staffTrip.validator');

/**
 * Find a trip and cancel it (R22.11). The admin and the organizer both use it.
 * It has no login check of its own: only put it behind one.
 *
 * @param {{ tripCancellationService: ReturnType<import('../services/tripCancellation.service').createTripCancellationService> }} services
 * @returns {import('express').Router}
 */
function createStaffTripRoutes(services) {
  const router = express.Router();
  const controller = createStaffTripController(services);

  router.get('/', validate(tripSearchSchema, 'query'), controller.findTrip);
  router.post(
    '/:id/cancel',
    validate(tripIdSchema, 'params'),
    validate(tripCancelSchema),
    controller.cancelTrip,
  );

  return router;
}

module.exports = { createStaffTripRoutes };
