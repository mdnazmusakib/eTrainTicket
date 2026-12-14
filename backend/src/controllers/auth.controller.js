const { REFRESH_TOKEN_DAYS } = require('../config/business');

const COOKIE_NAME = 'refreshToken';

const COOKIE_OPTIONS = {
  // JavaScript in the page cannot read it, so an injected script cannot steal it.
  httpOnly: true,
  // Only over HTTPS. Browsers make an exception for localhost.
  secure: true,
  // Other websites cannot send requests with this cookie, except normal links.
  sameSite: 'lax',
  // The browser sends it only to the login endpoints.
  path: '/api/auth',
};

/**
 * Reads requests and sends answers. All rules are in the service.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/verification.service').createVerificationService>} services.verificationService
 */
function createAuthController({ authService, verificationService }) {
  /** The refresh token goes only into the cookie, never into the JSON. */
  function sendSession(res, { refreshToken, ...session }) {
    res.cookie(COOKIE_NAME, refreshToken, {
      ...COOKIE_OPTIONS,
      maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
    });
    res.status(200).json(session);
  }

  return {
    async register(req, res) {
      const user = await authService.register(req.body);
      res.status(201).json({ user });
    },

    async login(req, res) {
      sendSession(res, await authService.login(req.body));
    },

    async refresh(req, res) {
      sendSession(res, await authService.refresh(req.cookies[COOKIE_NAME]));
    },

    async logout(req, res) {
      await authService.logout(req.cookies[COOKIE_NAME]);
      res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
      res.status(204).end();
    },

    async resendCode(req, res) {
      await verificationService.sendCode(req.user.id);
      res.status(204).end();
    },

    async verifyEmail(req, res) {
      await verificationService.verifyEmail(req.user.id, req.body.code);
      res.status(200).json({ user: await authService.getUser(req.user.id) });
    },

    async me(req, res) {
      res.status(200).json({ user: await authService.getUser(req.user.id) });
    },
  };
}

module.exports = { createAuthController };
