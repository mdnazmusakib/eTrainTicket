const express = require('express');

const { createAdminController } = require('../controllers/admin.controller');
const { createAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');
const { validate } = require('../middleware/validate');
const {
  roleSchema,
  searchSchema,
  tripCancelSchema,
  tripIdSchema,
  tripSearchSchema,
  userIdSchema,
} = require('../validators/admin.validator');
const { feedbackListSchema } = require('../validators/feedback.validator');

/**
 * The admin API. The /api/admin prefix is added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/admin.service').createAdminService>} services.adminService
 * @param {ReturnType<import('../services/feedback.service').createFeedbackService>} services.feedbackService
 * @param {ReturnType<import('../services/tripCancellation.service').createTripCancellationService>} services.tripCancellationService
 * @returns {import('express').Router}
 */
function createAdminRoutes({
  authService,
  adminService,
  feedbackService,
  tripCancellationService,
}) {
  const router = express.Router();
  const controller = createAdminController({
    adminService,
    feedbackService,
    tripCancellationService,
  });

  // WHY here and not on each route: a new admin route is then protected, even
  // when someone forgets to think about it.
  router.use(createAuth(authService), requireRole('ADMIN'));

  router.get('/users', validate(searchSchema, 'query'), controller.findUser);
  router.patch(
    '/users/:id/role',
    validate(userIdSchema, 'params'),
    validate(roleSchema),
    controller.changeRole,
  );
  router.get(
    '/trips',
    validate(tripSearchSchema, 'query'),
    controller.findTrip,
  );
  router.post(
    '/trips/:id/cancel',
    validate(tripIdSchema, 'params'),
    validate(tripCancelSchema),
    controller.cancelTrip,
  );
  router.get(
    '/feedback',
    validate(feedbackListSchema, 'query'),
    controller.listFeedback,
  );

  return router;
}

module.exports = { createAdminRoutes };
