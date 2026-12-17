const express = require('express');

const { RATE_LIMITS } = require('../config/business');
const { createAuthController } = require('../controllers/auth.controller');
const { createRateLimit } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');
const {
  codeSchema,
  loginSchema,
  registerSchema,
} = require('../validators/auth.validator');

/**
 * Maps URLs to controller functions. The /api/auth prefix is added in app.js.
 *
 * @param {object} services
 * @param {import('express').RequestHandler} services.auth the check of the login
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/verification.service').createVerificationService>} services.verificationService
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} services.rateLimiter
 * @returns {import('express').Router}
 */
function createAuthRoutes({
  auth,
  authService,
  verificationService,
  rateLimiter,
}) {
  const router = express.Router();
  const controller = createAuthController({ authService, verificationService });
  const rateLimit = createRateLimit(rateLimiter);

  // WHY the limit comes first: the password check is slow on purpose, so too
  // many requests must stop before it.
  router.post(
    '/register',
    rateLimit(RATE_LIMITS.REGISTER),
    validate(registerSchema),
    controller.register,
  );
  router.post(
    '/login',
    rateLimit(RATE_LIMITS.LOGIN),
    validate(loginSchema),
    controller.login,
  );
  router.post('/refresh', rateLimit(RATE_LIMITS.REFRESH), controller.refresh);
  router.post('/logout', controller.logout);
  router.post(
    '/verify-email',
    auth,
    validate(codeSchema),
    controller.verifyEmail,
  );
  router.post('/verify-email/resend', auth, controller.resendCode);
  router.get('/me', auth, controller.me);

  return router;
}

module.exports = { createAuthRoutes };
