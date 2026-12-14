const { REFRESH_TOKEN_DAYS } = require('../config/business');
const { UnauthorizedError } = require('../lib/errors');
const { hashPassword, isCorrectPassword } = require('../lib/password');
const {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  readAccessToken,
} = require('../lib/tokens');
const otpRepository = require('../repositories/otp.repository');
const refreshTokenRepository = require('../repositories/refreshToken.repository');
const userRepository = require('../repositories/user.repository');

const REFRESH_TOKEN_MS = REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000;

/**
 * Creates the service for accounts and logins.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {string} needs.jwtSecret
 * @param {() => Date} needs.now passed in, so that tests can move the clock
 * @param {ReturnType<import('./verification.service').createVerificationService>} needs.verificationService
 */
function createAuthService({ prisma, jwtSecret, now, verificationService }) {
  /** Saves a new refresh token and returns the real one, which is not stored. */
  async function issueRefreshToken(db, userId) {
    const refreshToken = createRefreshToken();
    await refreshTokenRepository.insertToken(db, {
      userId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(now().getTime() + REFRESH_TOKEN_MS),
    });

    return refreshToken;
  }

  /** What the app needs after a login or a refresh. */
  async function toSession(userId, refreshToken) {
    return {
      accessToken: createAccessToken(userId, jwtSecret, now()),
      refreshToken,
      user: await getUser(userId),
    };
  }

  /**
   * Creates an account with the role USER (R1.1) and sends the first email code.
   * The user must log in afterwards.
   *
   * @param {{ name: string, email: string, phone: string, nid: string, password: string }} account
   * @throws {import('../lib/errors').ConflictError} when the email, phone or NID is already used
   */
  async function register({ password, ...account }) {
    const passwordHash = await hashPassword(password);

    const user = await userRepository.createUser(prisma, {
      ...account,
      passwordHash,
    });

    try {
      await verificationService.sendCode(user.id);
    } catch (error) {
      // WHY not an error for the user: the account exists. They can log in and
      // ask for a new code.
      console.error('The first email code was not sent:', error.message);
    }

    return user;
  }

  /**
   * @param {{ phone: string, password: string }} input
   * @throws {UnauthorizedError} the same error for an unknown phone and a wrong password (R1.4)
   */
  async function login({ phone, password }) {
    const user = await userRepository.findLoginByPhone(prisma, phone);

    if (!user || !(await isCorrectPassword(password, user.passwordHash))) {
      throw new UnauthorizedError(
        'WRONG_LOGIN',
        'The phone number or the password is wrong.',
      );
    }

    return toSession(user.id, await issueRefreshToken(prisma, user.id));
  }

  /**
   * Exchanges a refresh token for a new one. Each token works once (BR-04).
   *
   * @param {string} [refreshToken]
   * @throws {UnauthorizedError} when it is missing, unknown, expired or already used
   */
  async function refresh(refreshToken) {
    if (!refreshToken) {
      throw new UnauthorizedError();
    }

    const tokenHash = hashRefreshToken(refreshToken);
    const saved = await refreshTokenRepository.findToken(prisma, tokenHash);
    if (!saved || saved.expiresAt <= now()) {
      throw new UnauthorizedError();
    }

    // WHY a transaction: if saving the new token fails, the old one still works.
    const newToken = await prisma.$transaction(async (tx) => {
      const isFirstUse = await refreshTokenRepository.revokeToken(
        tx,
        tokenHash,
        now(),
      );

      return isFirstUse ? issueRefreshToken(tx, saved.userId) : null;
    });

    if (!newToken) {
      // Two people have this token, and we cannot know who is the thief. So
      // everyone must log in again. WHY outside the transaction: the error
      // below would undo it.
      await refreshTokenRepository.revokeAllTokens(prisma, saved.userId, now());
      throw new UnauthorizedError();
    }

    return toSession(saved.userId, newToken);
  }

  /**
   * Ends this login. Other devices stay logged in.
   *
   * @param {string} [refreshToken]
   */
  async function logout(refreshToken) {
    if (refreshToken) {
      await refreshTokenRepository.revokeToken(
        prisma,
        hashRefreshToken(refreshToken),
        now(),
      );
    }
  }

  /**
   * @param {string} [accessToken]
   * @returns {number} the user id
   * @throws {UnauthorizedError}
   */
  function identify(accessToken) {
    const userId =
      accessToken && readAccessToken(accessToken, jwtSecret, now());
    if (!userId) {
      throw new UnauthorizedError();
    }

    return userId;
  }

  /**
   * @param {number} userId
   * @throws {UnauthorizedError} when the account no longer exists
   */
  async function getUser(userId) {
    const user = await userRepository.findUser(prisma, userId);
    if (!user) {
      throw new UnauthorizedError();
    }

    return user;
  }

  /**
   * @param {number} userId
   * @param {string} password
   * @returns {Promise<boolean>}
   * @throws {UnauthorizedError} when the account no longer exists
   */
  async function isPasswordOf(userId, password) {
    const passwordHash = await userRepository.findPasswordHash(prisma, userId);
    if (!passwordHash) {
      throw new UnauthorizedError();
    }

    return isCorrectPassword(password, passwordHash);
  }

  /**
   * Saves a new password and ends every login (R21.2). The caller gets a new
   * login. Check the current password first.
   *
   * @param {number} userId
   * @param {string} newPassword
   */
  async function setPassword(userId, newPassword) {
    const passwordHash = await hashPassword(newPassword);

    // WHY a transaction: never a new password with the old logins still open.
    const refreshToken = await prisma.$transaction(async (tx) => {
      await userRepository.updateUser(tx, userId, { passwordHash });
      await refreshTokenRepository.deleteAllTokens(tx, userId);
      // Someone who knew the old password may have started a change.
      await otpRepository.deleteChangeCodes(tx, userId);

      return issueRefreshToken(tx, userId);
    });

    return toSession(userId, refreshToken);
  }

  return {
    getUser,
    identify,
    isPasswordOf,
    login,
    logout,
    refresh,
    register,
    setPassword,
  };
}

module.exports = { createAuthService };
