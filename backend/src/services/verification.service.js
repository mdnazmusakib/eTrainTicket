const crypto = require('node:crypto');

const {
  CODE_MAX_TRIES,
  CODE_MINUTES,
  RATE_LIMITS,
} = require('../config/business');
const {
  ConflictError,
  EmailNotSentError,
  UnauthorizedError,
  WrongCodeError,
} = require('../lib/errors');
const otpRepository = require('../repositories/otp.repository');
const userRepository = require('../repositories/user.repository');

const PURPOSE = 'VERIFY_EMAIL';

/**
 * Creates the service that proves that an email address belongs to a user (R1.3).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {string} needs.secret the key for the hashes of the codes
 * @param {() => Date} needs.now
 * @param {import('../lib/mailer').Mailer} needs.mailer
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} needs.rateLimiter
 */
function createVerificationService({
  prisma,
  secret,
  now,
  mailer,
  rateLimiter,
}) {
  /**
   * WHY the user is part of the hash: two users with the same code then have
   * different hashes.
   */
  function hashCode(userId, code) {
    return crypto
      .createHmac('sha256', secret)
      .update(`otp:${PURPOSE}:${userId}:${code}`)
      .digest('hex');
  }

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
   * @throws {import('../lib/errors').TooManyRequestsError} after 3 codes in 10 minutes (BR-32)
   * @throws {EmailNotSentError}
   */
  async function sendCode(userId) {
    const { name, email } = await findUnverifiedUser(userId);
    // WHY here and not in a middleware: the code after the registration counts too.
    await rateLimiter.hit(RATE_LIMITS.CODE_EMAIL, `user:${userId}`);

    // WHY randomInt: Math.random() can be predicted.
    const code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
    await otpRepository.replaceCode(prisma, {
      userId,
      purpose: PURPOSE,
      codeHash: hashCode(userId, code),
      expiresAt: new Date(now().getTime() + CODE_MINUTES * 60_000),
    });

    try {
      await mailer.send({
        to: email,
        subject: 'Your verification code',
        text: [
          `Hello ${name},`,
          `Your code is ${code}. It works for ${CODE_MINUTES} minutes.`,
          'If you did not create an account, you can ignore this email.',
          'This is a learning project, not an official Bangladesh Railway service.',
        ].join('\n\n'),
      });
    } catch (error) {
      console.error('A code email was not sent:', error.message);
      throw new EmailNotSentError();
    }
  }

  /**
   * @param {number} userId
   * @param {string} code
   * @throws {WrongCodeError} when it is wrong, too old, replaced, or after 5 wrong tries
   */
  async function verifyEmail(userId, code) {
    await findUnverifiedUser(userId);

    const codeHash = hashCode(userId, code);
    const savedHash = await otpRepository.takeTry(prisma, {
      userId,
      purpose: PURPOSE,
      maxTries: CODE_MAX_TRIES,
      now: now(),
    });
    if (savedHash !== codeHash) {
      throw new WrongCodeError();
    }

    // WHY a transaction: the code is used and the user is verified, or neither.
    await prisma.$transaction(async (tx) => {
      const isStillValid = await otpRepository.deleteCode(tx, {
        userId,
        purpose: PURPOSE,
        codeHash,
      });
      if (!isStillValid) {
        throw new WrongCodeError();
      }

      await userRepository.markVerified(tx, userId);
    });
  }

  return { sendCode, verifyEmail };
}

module.exports = { createVerificationService };
