const { ForbiddenError } = require('../lib/errors');

/**
 * Creates the check "is the email verified?" (BR-02). Booking uses it from
 * phase P4. Use it after the auth check.
 *
 * @param {ReturnType<import('../services/auth.service').createAuthService>} authService
 * @returns {import('express').RequestHandler}
 */
function createRequireVerified(authService) {
  return async (req, res, next) => {
    const { isVerified } = await authService.getUser(req.user.id);

    if (!isVerified) {
      throw new ForbiddenError(
        'EMAIL_NOT_VERIFIED',
        'Please verify your email first.',
      );
    }

    next();
  };
}

module.exports = { createRequireVerified };
