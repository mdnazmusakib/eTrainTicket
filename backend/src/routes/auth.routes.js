const express = require('express');

const { createAuthController } = require('../controllers/auth.controller');
const { createAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { loginSchema, registerSchema } = require('../validators/auth.validator');

/**
 * Maps URLs to controller functions. The /api/auth prefix is added in app.js.
 *
 * @param {ReturnType<import('../services/auth.service').createAuthService>} authService
 * @returns {import('express').Router}
 */
function createAuthRoutes(authService) {
  const router = express.Router();
  const controller = createAuthController(authService);

  router.post('/register', validate(registerSchema), controller.register);
  router.post('/login', validate(loginSchema), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', createAuth(authService), controller.me);

  return router;
}

module.exports = { createAuthRoutes };
