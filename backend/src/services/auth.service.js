const crypto = require('node:crypto');

const {
  RATE_LIMITS,
  REFRESH_GRACE_SECONDS,
  REFRESH_TOKEN_DAYS,
} = require('../config/business');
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
const { logger } = require('../lib/logger');

const REFRESH_TOKEN_MS = REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000;

/**
 * Creates the service for accounts and logins.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {string} needs.jwtSecret
 * @param {() => Date} needs.now passed in, so that tests can move the clock
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} needs.rateLimiter
 * @param {ReturnType<import('./verification.service').createVerificationService>} needs.verificationService
 */
function createAuthService({
  prisma,
  jwtSecret,
  now,
  rateLimiter,
  verificationService,
}) {
  /**
   * Saves a new refresh token and returns the real one, which is not stored.
   *
   * @param {object} db
   * @param {{ userId: number, tokenVersion: number, sessionId: string }} login with
   *   the version from the moment when the password was checked. So a login that
   *   is still running during a password change is invalid from the start.
   */
  async function issueRefreshToken(db, login) {
    const refreshToken = createRefreshToken();
    await refreshTokenRepository.insertToken(db, {
      ...login,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(now().getTime() + REFRESH_TOKEN_MS),
    });

    return refreshToken;
  }

  /** What the app needs after a login or a refresh. */
  async function toSession(login, refreshToken) {
    return {
      accessToken: createAccessToken(login, jwtSecret, now()),
      refreshToken,
      user: await getUser(login.userId),
    };
  }

  /** A new login on one device. */
  function startLogin(userId, tokenVersion) {
    return { userId, tokenVersion, sessionId: crypto.randomUUID() };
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

    let emailCode = null;
    try {
      emailCode = await verificationService.sendCode(user.id);
    } catch (error) {
      // WHY not an error for the user: the account exists. They can log in and
      // ask for a new code.
      logger.error('The first email code was not sent:', error);
    }

    return { user, emailCode };
  }

  /**
   * @param {{ phone: string, password: string }} input
   * @throws {UnauthorizedError} the same error for an unknown phone and a wrong password (R1.4)
   * @throws {import('../lib/errors').TooManyRequestsError} after 10 wrong logins for this phone (BR-32)
   */
  async function login({ phone, password }) {
    // WHY count before the check: many guesses can arrive together.
    await rateLimiter.hit(RATE_LIMITS.WRONG_LOGIN, `phone:${phone}`);
    const user = await userRepository.findLoginByPhone(prisma, phone);

    if (!(await isCorrectPassword(password, user?.passwordHash))) {
      throw new UnauthorizedError(
        'WRONG_LOGIN',
        'The phone number or the password is wrong.',
      );
    }

    // Only wrong logins count.
    await rateLimiter.reset(RATE_LIMITS.WRONG_LOGIN, `phone:${phone}`);

    const newLogin = startLogin(user.id, user.tokenVersion);
    return toSession(newLogin, await issueRefreshToken(prisma, newLogin));
  }

  /**
   * Exchanges a refresh token for a new one. Each token works once, and 10 more
   * seconds after that (BR-04).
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
    // The password has changed since this login.
    if (saved.tokenVersion !== saved.user.tokenVersion) {
      throw new UnauthorizedError();
    }
    const { userId, tokenVersion, sessionId } = saved;
    const sameLogin = { userId, tokenVersion, sessionId };

    // WHY a transaction: if saving the new token fails, the old one still works.
    const newToken = await prisma.$transaction(async (tx) => {
      // WHY a lock: a logout must not miss the new token that is saved below.
      await refreshTokenRepository.lockSession(tx, sessionId);
      const graceStart = now().getTime() - REFRESH_GRACE_SECONDS * 1000;
      const isAllowed =
        (await refreshTokenRepository.revokeToken(tx, tokenHash, now())) ||
        (await refreshTokenRepository.wasReplacedSince(
          tx,
          tokenHash,
          new Date(graceStart),
        ));

      return isAllowed ? issueRefreshToken(tx, sameLogin) : null;
    });

    if (!newToken) {
      // A logout in this moment deletes the token. That is not a thief.
      const isReused = await refreshTokenRepository.findToken(
        prisma,
        tokenHash,
      );
      if (isReused) {
        // Two people have this token, and we cannot know who is the thief. So
        // everyone must log in again. WHY outside the transaction: the error
        // below would undo it.
        await endAllLogins(prisma, userId);
      }
      throw new UnauthorizedError();
    }

    return toSession(sameLogin, newToken);
  }

  /**
   * Ends every login on every device, at once.
   *
   * @returns {Promise<number>} the version for new tokens
   */
  async function endAllLogins(db, userId) {
    const tokenVersion = await userRepository.raiseTokenVersion(db, userId);
    await refreshTokenRepository.deleteAllTokens(db, userId);

    return tokenVersion;
  }

  /**
   * Ends this login in every tab, at once. Other devices stay logged in.
   *
   * @param {string} [refreshToken]
   */
  async function logout(refreshToken) {
    const tokenHash = refreshToken && hashRefreshToken(refreshToken);
    const saved =
      tokenHash && (await refreshTokenRepository.findToken(prisma, tokenHash));
    if (!saved) {
      return;
    }

    await prisma.$transaction(async (tx) => {
      // Waits for a refresh of another tab that is still running. Its new token
      // would otherwise appear just after the delete.
      await refreshTokenRepository.lockSession(tx, saved.sessionId);
      await refreshTokenRepository.deleteSession(tx, saved.sessionId);
    });
  }

  /**
   * @param {string} [accessToken]
   * @returns {Promise<{ id: number, role: string, isVerified: boolean }>}
   * @throws {UnauthorizedError} also after the logout, or when the password has changed
   */
  async function identify(accessToken) {
    const token = accessToken && readAccessToken(accessToken, jwtSecret, now());
    if (!token) {
      throw new UnauthorizedError();
    }

    const user = await userRepository.findTokenOwner(prisma, token);
    if (!user || user.tokenVersion !== token.tokenVersion) {
      throw new UnauthorizedError();
    }

    return { id: user.id, role: user.role, isVerified: user.isVerified };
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
    const session = await prisma.$transaction(async (tx) => {
      await userRepository.updateUser(tx, userId, { passwordHash });
      const tokenVersion = await endAllLogins(tx, userId);
      // Someone who knew the old password may have started a change.
      await otpRepository.deleteChangeCodes(tx, userId);

      const login = startLogin(userId, tokenVersion);
      return { login, refreshToken: await issueRefreshToken(tx, login) };
    });

    return toSession(session.login, session.refreshToken);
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
