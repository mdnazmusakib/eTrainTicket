const express = require('express');

const { createAdminController } = require('../controllers/admin.controller');
const { createAuth } = require('../middleware/auth');
const { createRequireRole } = require('../middleware/requireRole');
const { validate } = require('../middleware/validate');
const {
  roleSchema,
  searchSchema,
  userIdSchema,
} = require('../validators/admin.validator');

/**
 * The admin API. The /api/admin prefix is added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/admin.service').createAdminService>} services.adminService
 * @returns {import('express').Router}
 */
function createAdminRoutes({ authService, adminService }) {
  const router = express.Router();
  const controller = createAdminController(adminService);

  // WHY here and not on each route: a new admin route is then protected, even
  // when someone forgets to think about it.
  router.use(createAuth(authService), createRequireRole(authService)('ADMIN'));

  router.get('/users', validate(searchSchema, 'query'), controller.findUser);
  router.patch(
    '/users/:id/role',
    validate(userIdSchema, 'params'),
    validate(roleSchema),
    controller.changeRole,
  );

  return router;
}

module.exports = { createAdminRoutes };
