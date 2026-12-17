/**
 * Creates the check "too many requests?" (R15). Too many requests get 429.
 *
 * @example router.post('/login', rateLimit(RATE_LIMITS.LOGIN), controller.login)
 *
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} rateLimiter
 * @returns {(rule: import('../lib/rateLimiter').Rule) => import('express').RequestHandler}
 */
function createRateLimit(rateLimiter) {
  return (rule) => async (req, res, next) => {
    // R15.3: people in one house share an IP address, so a logged-in user is
    // counted alone. This needs the auth check before it.
    const who = req.user ? `user:${req.user.id}` : `ip:${req.clientIp}`;

    await rateLimiter.hit(rule, who);
    next();
  };
}

module.exports = { createRateLimit };
