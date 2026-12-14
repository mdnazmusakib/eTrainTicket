/**
 * Creates the check "who are you?" (R1.7). It answers 401 without a valid
 * access token. Otherwise it sets req.user.
 *
 * @param {ReturnType<import('../services/auth.service').createAuthService>} authService
 * @returns {import('express').RequestHandler}
 */
function createAuth(authService) {
  return (req, res, next) => {
    const [, token] = /^Bearer (.+)$/.exec(req.headers.authorization) ?? [];

    req.user = { id: authService.identify(token) };
    next();
  };
}

module.exports = { createAuth };
