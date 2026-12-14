const { ForbiddenError } = require('../lib/errors');

/**
 * The check "what may you do?" (R1.7). Use it after the auth check, which has
 * just read the role from the database.
 *
 * @example router.get('/counter', auth, requireRole('COUNTER_STAFF'), controller.open)
 *
 * @param {...string} roles
 * @returns {import('express').RequestHandler}
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      throw new ForbiddenError();
    }

    next();
  };
}

module.exports = { requireRole };
