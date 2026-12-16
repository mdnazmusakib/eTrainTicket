const express = require('express');

const {
  createOrganizerController,
} = require('../controllers/organizer.controller');
const { createAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');
const { validate } = require('../middleware/validate');
const {
  extraCoachSchema,
  holidayNumberSchema,
  holidayPreviewSchema,
  holidayTrainSchema,
  planIdSchema,
} = require('../validators/organizer.validator');
const { createStaffTripRoutes } = require('./staffTrip.routes');

/**
 * The API of the organizer. The /api/organizer prefix is added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/extraCoach.service').createExtraCoachService>} services.extraCoachService
 * @param {ReturnType<import('../services/holidayTrain.service').createHolidayTrainService>} services.holidayTrainService
 * @param {ReturnType<import('../services/tripCancellation.service').createTripCancellationService>} services.tripCancellationService
 * @returns {import('express').Router}
 */
function createOrganizerRoutes({
  authService,
  extraCoachService,
  holidayTrainService,
  tripCancellationService,
}) {
  const router = express.Router();
  const controller = createOrganizerController({
    extraCoachService,
    holidayTrainService,
  });

  // For every route of the organizer, also for new ones.
  router.use(createAuth(authService), requireRole('ORGANIZER'));

  router.get('/extra-coaches', controller.listExtraCoaches);
  router.post(
    '/extra-coaches',
    validate(extraCoachSchema),
    controller.addExtraCoaches,
  );
  router.delete(
    '/extra-coaches/:id',
    validate(planIdSchema, 'params'),
    controller.removeExtraCoaches,
  );
  router.get('/holiday-trains', controller.listHolidayTrains);
  router.get(
    '/holiday-trains/preview',
    validate(holidayPreviewSchema, 'query'),
    controller.previewHolidayTrain,
  );
  router.post(
    '/holiday-trains',
    validate(holidayTrainSchema),
    controller.addHolidayTrain,
  );
  router.delete(
    '/holiday-trains/:number',
    validate(holidayNumberSchema, 'params'),
    controller.removeHolidayTrain,
  );
  router.use('/trips', createStaffTripRoutes({ tripCancellationService }));

  return router;
}

module.exports = { createOrganizerRoutes };
