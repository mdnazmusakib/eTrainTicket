const {
  ConflictError,
  EmailNotSentError,
  UnauthorizedError,
} = require('../lib/errors');
const { codeEmail } = require('../lib/messages');
const userRepository = require('../repositories/user.repository');
const { logger } = require('../lib/logger');

const PURPOSE = 'VERIFY_EMAIL';

/**
 * Creates the service that proves that an email address belongs to a user (R1.3).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/emailSender').createEmailSender>} needs.emailSender
 * @param {ReturnType<import('./oneTimeCode.service').createOneTimeCodeService>} needs.oneTimeCodeService
 */
function createVerificationService({
  prisma,
  emailSender,
  oneTimeCodeService,
}) {
  async function findUnverifiedUser(userId) {
    const user = await userRepository.findUser(prisma, userId);
    if (!user) {
      throw new UnauthorizedError();
    }
    if (user.isVerified) {
      throw new ConflictError(
        'ALREADY_VERIFIED',
        'This account is already verified.',
      );
    }

    return user;
  }

  /**
   * Sends a new code. The older code stops working.
   *
   * WHY it returns the code: the app sends no real emails. So the website shows
   * the code of a new account in a pop-up (Sakib, 2026-12-16). With real emails,
   * this must go away: the code would no longer prove who owns the address.
   *
   * @param {number} userId
   * @returns {Promise<string>}
   * @throws {import('../lib/errors').TooManyRequestsError}
   * @throws {EmailNotSentError}
   */
  async function sendCode(userId) {
    const { email } = await findUnverifiedUser(userId);

    return oneTimeCodeService.send({
      userId,
      purpose: PURPOSE,
      email,
      deliver: (code) =>
        sendCodeEmail(emailSender, { userId, to: email, code }),
    });
  }

  /**
   * @param {number} userId
   * @param {string} code
   * @throws {import('../lib/errors').WrongCodeError}
   */
  async function verifyEmail(userId, code) {
    await findUnverifiedUser(userId);

    await oneTimeCodeService.use({ userId, purpose: PURPOSE, code }, (tx) =>
      userRepository.updateUser(tx, userId, { isVerified: true }),
    );
  }

  return { sendCode, verifyEmail };
}

/**
 * @param {ReturnType<import('../lib/emailSender').createEmailSender>} emailSender
 * @param {{ userId: number, to: string, code: string }} mail
 * @throws {EmailNotSentError}
 */
async function sendCodeEmail(emailSender, { userId, to, code }) {
  try {
    await emailSender.send({ userId, to, ...codeEmail({ code }) });
  } catch (error) {
    logger.error('A code email was not sent:', error);
    throw new EmailNotSentError();
  }
}

module.exports = { createVerificationService, sendCodeEmail };
