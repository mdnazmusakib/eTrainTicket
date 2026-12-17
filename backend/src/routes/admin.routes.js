const express = require('express');

const { createAdminController } = require('../controllers/admin.controller');
const { requireRole } = require('../middleware/requireRole');
const { validate } = require('../middleware/validate');
const {
  roleSchema,
  searchSchema,
  userIdSchema,
} = require('../validators/admin.validator');
const { feedbackListSchema } = require('../validators/feedback.validator');
const { createStaffTripRoutes } = require('./staffTrip.routes');

/**
 * The admin API. The /api/admin prefix is added in app.js.
 *
 * @param {object} services
 * @param {import('express').RequestHandler} services.auth the check of the login
 * @param {ReturnType<import('../services/admin.service').createAdminService>} services.adminService
 * @param {ReturnType<import('../services/feedback.service').createFeedbackService>} services.feedbackService
 * @param {ReturnType<import('../services/tripCancellation.service').createTripCancellationService>} services.tripCancellationService
 * @returns {import('express').Router}
 */
function createAdminRoutes({
  auth,
  adminService,
  feedbackService,
  tripCancellationService,
}) {
  const router = express.Router();
  const controller = createAdminController({ adminService, feedbackService });

  // WHY here and not on each route: a new admin route is then protected, even
  // when someone forgets to think about it.
  router.use(auth, requireRole('ADMIN'));

  router.get('/users', validate(searchSchema, 'query'), controller.findUser);
  router.patch(
    '/users/:id/role',
    validate(userIdSchema, 'params'),
    validate(roleSchema),
    controller.changeRole,
  );
  router.use('/trips', createStaffTripRoutes({ tripCancellationService }));
  router.get(
    '/feedback',
    validate(feedbackListSchema, 'query'),
    controller.listFeedback,
  );

  return router;
}

module.exports = { createAdminRoutes };
