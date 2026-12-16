const { sendSession } = require('./sessionCookie');

/**
 * @param {object} services
 * @param {ReturnType<import('../services/profile.service').createProfileService>} services.profileService
 * @param {ReturnType<import('../services/emailOutbox.service').createEmailOutboxService>} services.emailOutboxService
 */
function createProfileController({ profileService, emailOutboxService }) {
  return {
    async changeName(req, res) {
      const user = await profileService.changeName(req.user.id, req.body.name);
      res.status(200).json({ user });
    },

    async requestEmail(req, res) {
      await profileService.requestEmailChange(req.user.id, req.body);
      res.status(204).end();
    },

    async confirmEmail(req, res) {
      const user = await profileService.confirmEmailChange(
        req.user.id,
        req.body.code,
      );
      res.status(200).json({ user });
    },

    async requestPhone(req, res) {
      await profileService.requestPhoneChange(req.user.id, req.body);
      res.status(204).end();
    },

    async confirmPhone(req, res) {
      const user = await profileService.confirmPhoneChange(
        req.user.id,
        req.body.code,
      );
      res.status(200).json({ user });
    },

    async changePassword(req, res) {
      sendSession(
        res,
        await profileService.changePassword(req.user.id, req.body),
      );
    },

    async listSms(req, res) {
      const messages = await profileService.listSms(req.user.id);
      res.status(200).json({ messages });
    },

    async listEmails(req, res) {
      const { after } = req.query;
      res
        .status(200)
        .json(
          await profileService.listEmails(req.user.id, after && Number(after)),
        );
    },

    async listWaitingEmails(req, res) {
      const emails = await emailOutboxService.listWaiting(req.user.id);
      res.status(200).json({ emails });
    },
  };
}

module.exports = { createProfileController };
