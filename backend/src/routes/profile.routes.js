const express = require('express');

const {
  createProfileController,
} = require('../controllers/profile.controller');
const { createAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { codeSchema } = require('../validators/auth.validator');
const {
  emailListSchema,
  emailSchema,
  nameSchema,
  passwordSchema,
  phoneSchema,
} = require('../validators/profile.validator');

/**
 * What users do with their own account. The /api prefix is added in app.js.
 *
 * WHY no user id in any URL: the id always comes from the token, so nobody can
 * ask for the data of someone else.
 *
 * @param {object} services
 * @param {ReturnType<import('../services/auth.service').createAuthService>} services.authService
 * @param {ReturnType<import('../services/profile.service').createProfileService>} services.profileService
 * @param {ReturnType<import('../services/emailOutbox.service').createEmailOutboxService>} services.emailOutboxService
 * @returns {import('express').Router}
 */
function createProfileRoutes({
  authService,
  profileService,
  emailOutboxService,
}) {
  const router = express.Router();
  const controller = createProfileController({
    profileService,
    emailOutboxService,
  });

  router.use(['/profile', '/sms', '/emails'], createAuth(authService));

  router.patch('/profile', validate(nameSchema), controller.changeName);
  router.post('/profile/email', validate(emailSchema), controller.requestEmail);
  router.post(
    '/profile/email/confirm',
    validate(codeSchema),
    controller.confirmEmail,
  );
  router.post('/profile/phone', validate(phoneSchema), controller.requestPhone);
  router.post(
    '/profile/phone/confirm',
    validate(codeSchema),
    controller.confirmPhone,
  );
  router.put(
    '/profile/password',
    validate(passwordSchema),
    controller.changePassword,
  );
  router.get('/sms', controller.listSms);
  router.get(
    '/emails',
    validate(emailListSchema, 'query'),
    controller.listEmails,
  );
  router.get('/emails/waiting', controller.listWaitingEmails);

  return router;
}

module.exports = { createProfileRoutes };
