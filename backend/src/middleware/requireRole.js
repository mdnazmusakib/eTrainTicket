const { ForbiddenError } = require('../lib/errors');

/**
 * Creates the check "what may you do?" (R1.7). Use it after the auth check.
 *
 * WHY it asks the database every time: when the admin changes a role, the
 * change counts at once, not only when the 15-minute token ends.
 *
 * @example router.get('/counter', auth, requireRole('COUNTER_STAFF'), controller.open)
 *
 * @param {ReturnType<import('../services/auth.service').createAuthService>} authService
 * @returns {(...roles: string[]) => import('express').RequestHandler}
 */
function createRequireRole(authService) {
  return (...roles) =>
    async (req, res, next) => {
      const { role } = await authService.getUser(req.user.id);

      if (!roles.includes(role)) {
        throw new ForbiddenError();
      }

      next();
    };
}

module.exports = { createRequireRole };
