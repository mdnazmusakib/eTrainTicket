const { ForbiddenError } = require('../lib/errors');

/**
 * The check "is the email verified?" (BR-02). Booking uses it from phase P4.
 * Use it after the auth check.
 *
 * @type {import('express').RequestHandler}
 */
function requireVerified(req, res, next) {
  if (!req.user.isVerified) {
    throw new ForbiddenError(
      'EMAIL_NOT_VERIFIED',
      'Please verify your email first.',
    );
  }

  next();
}

module.exports = { requireVerified };
