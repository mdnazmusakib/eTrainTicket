const {
  EMAILS_PER_PAGE,
  MESSAGE_PAGE_DAYS,
  RATE_LIMITS,
} = require('../config/business');
const { ConflictError, WrongPasswordError } = require('../lib/errors');
const { changeEmail, codeSms } = require('../lib/messages');
const emailLogRepository = require('../repositories/emailLog.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');
const smsLogRepository = require('../repositories/smsLog.repository');
const userRepository = require('../repositories/user.repository');
const { sendCodeEmail } = require('./verification.service');
const { logger } = require('../lib/logger');

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Creates the service for a user's own account (R21.1, R21.2, BR-36).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/emailSender').createEmailSender>} needs.emailSender
 * @param {ReturnType<import('../lib/smsSender').createSmsSender>} needs.smsSender
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} needs.rateLimiter
 * @param {ReturnType<import('./oneTimeCode.service').createOneTimeCodeService>} needs.oneTimeCodeService
 * @param {ReturnType<import('./auth.service').createAuthService>} needs.authService
 * @param {() => Date} needs.now
 */
function createProfileService({
  prisma,
  emailSender,
  smsSender,
  rateLimiter,
  oneTimeCodeService,
  authService,
  now,
}) {
  /**
   * Every sensitive change starts here, so someone with an open browser cannot
   * take over the account.
   *
   * @throws {import('../lib/errors').TooManyRequestsError} after 5 tries in a minute
   * @throws {WrongPasswordError}
   */
  async function checkPassword(userId, password) {
    await rateLimiter.hit(RATE_LIMITS.PASSWORD, `user:${userId}`);

    if (!(await authService.isPasswordOf(userId, password))) {
      throw new WrongPasswordError();
    }
  }

  /**
   * Tells the owner about a change. WHY an error is only logged: the change is
   * already saved, so "it failed" would be a wrong answer.
   *
   * @param {{ id: number, name: string, email: string }} owner as it was before the change
   * @param {'email address' | 'phone number' | 'password'} what
   */
  async function tellOwner({ id, name, email }, what) {
    try {
      await emailSender.send({
        userId: id,
        to: email,
        ...changeEmail({ name, what }),
      });
    } catch (error) {
      logger.error('A notice was not sent:', error);
    }
  }

  /**
   * An early, friendly answer. The unique index decides in the end, because
   * someone can take the value before the code arrives.
   *
   * @param {'email' | 'phone'} field
   * @param {string} value
   */
  async function refuseUsedValue(field, value) {
    if (await userRepository.isValueUsed(prisma, field, value)) {
      throw new ConflictError(
        'ALREADY_REGISTERED',
        `This ${field} is already registered.`,
        { [field]: 'is already registered' },
      );
    }
  }

  /**
   * @param {number} userId
   * @param {string} name
   */
  function changeName(userId, name) {
    return userRepository.updateUser(prisma, userId, { name });
  }

  /**
   * Sends a code to the new address. Nothing changes yet.
   *
   * @param {number} userId
   * @param {{ email: string, currentPassword: string }} input
   */
  async function requestEmailChange(userId, { email, currentPassword }) {
    await checkPassword(userId, currentPassword);
    await refuseUsedValue('email', email);

    await oneTimeCodeService.send({
      userId,
      purpose: 'CHANGE_EMAIL',
      newValue: email,
      email,
      deliver: (code) =>
        sendCodeEmail(emailSender, { userId, to: email, code }),
    });
  }

  /**
   * @param {number} userId
   * @param {string} code
   */
  async function confirmEmailChange(userId, code) {
    const before = await authService.getUser(userId);

    await oneTimeCodeService.use(
      { userId, purpose: 'CHANGE_EMAIL', code },
      async (tx, email) => {
        // The code arrived, so the new address is also verified (R1.3).
        await userRepository.updateUser(tx, userId, {
          email,
          isVerified: true,
        });
        await emailOutboxRepository.changeAddress(tx, userId, email);
      },
    );
    await tellOwner(before, 'email address');

    return authService.getUser(userId);
  }

  /**
   * Sends a simulated SMS with a code to the new number. Nothing changes yet.
   *
   * @param {number} userId
   * @param {{ phone: string, currentPassword: string }} input
   */
  async function requestPhoneChange(userId, { phone, currentPassword }) {
    await checkPassword(userId, currentPassword);
    await refuseUsedValue('phone', phone);

    await oneTimeCodeService.send({
      userId,
      purpose: 'CHANGE_PHONE',
      newValue: phone,
      deliver: (code) =>
        smsSender.send({ userId, phone, text: codeSms({ code }) }),
    });
  }

  /**
   * @param {number} userId
   * @param {string} code
   */
  async function confirmPhoneChange(userId, code) {
    const owner = await authService.getUser(userId);

    await oneTimeCodeService.use(
      { userId, purpose: 'CHANGE_PHONE', code },
      (tx, phone) => userRepository.updateUser(tx, userId, { phone }),
    );
    await tellOwner(owner, 'phone number');

    return authService.getUser(userId);
  }

  /**
   * @param {number} userId
   * @param {{ currentPassword: string, newPassword: string }} input
   * @returns a new login for this device. All other logins end.
   */
  async function changePassword(userId, { currentPassword, newPassword }) {
    await checkPassword(userId, currentPassword);

    const session = await authService.setPassword(userId, newPassword);
    await tellOwner(session.user, 'password');

    return session;
  }

  /** Older messages stay in the database, but nobody sees them. */
  const getOldestMoment = () =>
    new Date(now().getTime() - MESSAGE_PAGE_DAYS * DAY_MS);

  /** @param {number} userId */
  function listSms(userId) {
    return smsLogRepository.findNewestSms(prisma, userId, getOldestMoment());
  }

  /**
   * The emails that were sent to this user in the last days, the newest first. Like
   * in a mailbox, waiting and failed ones are not here. A new email address changes nothing here: the list belongs to
   * the account.
   *
   * @param {number} userId
   * @param {number} [afterId] the last email that the page already has
   */
  async function listEmails(userId, afterId) {
    // One more than we show: so we know if there are others.
    const rows = await emailLogRepository.findEmails(prisma, {
      userId,
      newerThan: getOldestMoment(),
      afterId,
      limit: EMAILS_PER_PAGE + 1,
    });

    return {
      emails: rows.slice(0, EMAILS_PER_PAGE),
      hasMore: rows.length > EMAILS_PER_PAGE,
    };
  }

  return {
    changeName,
    changePassword,
    confirmEmailChange,
    confirmPhoneChange,
    listEmails,
    listSms,
    requestEmailChange,
    requestPhoneChange,
  };
}

module.exports = { createProfileService };
