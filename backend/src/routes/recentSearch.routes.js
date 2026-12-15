const express = require('express');

const {
  createRecentSearchController,
} = require('../controllers/recentSearch.controller');
const { createAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { recentSearchSchema } = require('../validators/travel.validator');

/**
 * The last searches of the logged-in user. The /api/recent-searches prefix is
 * added in app.js.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/recentSearch.service').createRecentSearchService>} services.recentSearchService
 * @returns {import('express').Router}
 */
function createRecentSearchRoutes({ authService, recentSearchService }) {
  const router = express.Router();
  const controller = createRecentSearchController(recentSearchService);

  router.use(createAuth(authService));

  router.get('/', controller.list);
  router.post('/', validate(recentSearchSchema), controller.save);

  return router;
}

module.exports = { createRecentSearchRoutes };
