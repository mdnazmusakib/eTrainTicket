const express = require('express');

const { createHealthController } = require('../controllers/health.controller');

/**
 * Maps URLs to controller functions. The /api prefix is added in app.js.
 *
 * @param {{ healthService: ReturnType<import('../services/health.service').createHealthService>, commit: string | null }} needs
 * @returns {import('express').Router}
 */
function createHealthRoutes({ healthService, commit }) {
  const router = express.Router();
  const controller = createHealthController({ healthService, commit });

  router.get('/health', controller.getHealth);
  router.get('/health/ready', controller.getReady);

  return router;
}

module.exports = { createHealthRoutes };
