const crypto = require('node:crypto');

const {
  CODE_MAX_TRIES,
  CODE_MINUTES,
  RATE_LIMITS,
} = require('../config/business');
const { WrongCodeError } = require('../lib/errors');
const otpRepository = require('../repositories/otp.repository');

/** @typedef {import('@prisma/client').OtpPurpose} OtpPurpose */

/**
 * Creates and checks 6-digit codes (BR-01). It does not know what a code is for:
 * the services that use it do.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {string} needs.secret the key for the hashes of the codes
 * @param {() => Date} needs.now
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} needs.rateLimiter
 */
function createOneTimeCodeService({ prisma, secret, now, rateLimiter }) {
  /**
   * WHY the user and the purpose are part of the hash: a code then works only
   * for this user and this action.
   */
  function hashCode({ userId, purpose, code }) {
    return crypto
      .createHmac('sha256', secret)
      .update(`otp:${purpose}:${userId}:${code}`)
      .digest('hex');
  }

  /**
   * Creates a new code. An older code for the same purpose stops working.
   *
   * @param {object} request
   * @param {number} request.userId
   * @param {OtpPurpose} request.purpose
   * @param {string} [request.newValue] the new email or phone
   * @param {string} [request.email] where the code goes, when it is an email
   * @param {(code: string) => Promise<void>} request.deliver sends the code
   * @returns {Promise<string>} the code
   * @throws {import('../lib/errors').TooManyRequestsError} after 3 codes in 10 minutes for this user, or 5 in an hour to this address (BR-32)
   */
  async function send({ userId, purpose, newValue = null, email, deliver }) {
    await rateLimiter.hit(RATE_LIMITS.CODE, `user:${userId}`);
    if (email) {
      await rateLimiter.hit(RATE_LIMITS.CODE_ADDRESS, `email:${email}`);
    }

    // WHY randomInt: Math.random() can be predicted.
    const code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
    await otpRepository.replaceCode(prisma, {
      userId,
      purpose,
      newValue,
      codeHash: hashCode({ userId, purpose, code }),
      expiresAt: new Date(now().getTime() + CODE_MINUTES * 60_000),
    });

    await deliver(code);
    return code;
  }

  /**
   * Checks a code and then does the change that it was for.
   *
   * @param {{ userId: number, purpose: OtpPurpose, code: string }} input
   * @param {(tx: import('@prisma/client').Prisma.TransactionClient, newValue: string | null) => Promise<void>} apply
   * @throws {WrongCodeError} when it is wrong, too old, replaced, or after 5 wrong tries
   */
  async function use({ userId, purpose, code }, apply) {
    const codeHash = hashCode({ userId, purpose, code });
    const saved = await otpRepository.takeTry(prisma, {
      userId,
      purpose,
      maxTries: CODE_MAX_TRIES,
      now: now(),
    });
    if (saved?.codeHash !== codeHash) {
      throw new WrongCodeError();
    }

    // WHY a transaction: the code is used and the change is done, or neither.
    await prisma.$transaction(async (tx) => {
      const isStillValid = await otpRepository.deleteCode(tx, {
        userId,
        purpose,
        codeHash,
      });
      if (!isStillValid) {
        throw new WrongCodeError();
      }

      await apply(tx, saved.newValue);
    });
  }

  return { send, use };
}

module.exports = { createOneTimeCodeService };
