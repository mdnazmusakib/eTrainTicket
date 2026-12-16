const {
  clearSession,
  readRefreshToken,
  sendSession,
} = require('./sessionCookie');

/**
 * Reads requests and sends answers. All rules are in the service.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/verification.service').createVerificationService>} services.verificationService
 */
function createAuthController({ authService, verificationService }) {
  return {
    async register(req, res) {
      const { user, emailCode } = await authService.register(req.body);
      res.status(201).json({ user, emailCode });
    },

    async login(req, res) {
      sendSession(res, await authService.login(req.body));
    },

    async refresh(req, res) {
      sendSession(res, await authService.refresh(readRefreshToken(req)));
    },

    async logout(req, res) {
      await authService.logout(readRefreshToken(req));
      clearSession(res);
      res.status(204).end();
    },

    async resendCode(req, res) {
      const emailCode = await verificationService.sendCode(req.user.id);
      res.status(200).json({ emailCode });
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
