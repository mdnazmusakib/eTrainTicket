/**
 * Creates the check "who are you?" (R1.7). It answers 401 without a valid
 * access token. Otherwise it sets req.user to { id, role, isVerified }.
 *
 * WHY it asks the database every time: a password change or a new role counts
 * at once, not only when the 15-minute token ends.
 *
 * @param {ReturnType<import('../services/auth.service').createAuthService>} authService
 * @returns {import('express').RequestHandler}
 */
function createAuth(authService) {
  return async (req, res, next) => {
    const [, token] = /^Bearer (.+)$/.exec(req.headers.authorization) ?? [];

    // Everything behind a login is private. WHY before the check: the answer 401
    // must not be kept either.
    res.set('Cache-Control', 'no-store');
    req.user = await authService.identify(token);
    next();
  };
}

module.exports = { createAuth };
