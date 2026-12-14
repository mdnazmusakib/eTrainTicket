const {
  ConflictError,
  EmailNotSentError,
  UnauthorizedError,
} = require('../lib/errors');
const { codeEmail } = require('../lib/messages');
const userRepository = require('../repositories/user.repository');

const PURPOSE = 'VERIFY_EMAIL';

/**
 * Creates the service that proves that an email address belongs to a user (R1.3).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {import('../lib/mailer').Mailer} needs.mailer
 * @param {ReturnType<import('./oneTimeCode.service').createOneTimeCodeService>} needs.oneTimeCodeService
 */
function createVerificationService({ prisma, mailer, oneTimeCodeService }) {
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
   * @param {number} userId
   * @throws {import('../lib/errors').TooManyRequestsError}
   * @throws {EmailNotSentError}
   */
  async function sendCode(userId) {
    const { name, email } = await findUnverifiedUser(userId);

    await oneTimeCodeService.send({
      userId,
      purpose: PURPOSE,
      deliver: (code) => sendCodeEmail(mailer, { to: email, name, code }),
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
 * @param {import('../lib/mailer').Mailer} mailer
 * @param {{ to: string, name: string, code: string }} mail
 * @throws {EmailNotSentError}
 */
async function sendCodeEmail(mailer, { to, name, code }) {
  try {
    await mailer.send({ to, ...codeEmail({ name, code }) });
  } catch (error) {
    console.error('A code email was not sent:', error.message);
    throw new EmailNotSentError();
  }
}

module.exports = { createVerificationService, sendCodeEmail };
