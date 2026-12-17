const crypto = require('node:crypto');

const jwt = require('jsonwebtoken');

const { ACCESS_TOKEN_MINUTES } = require('../config/business');

const ALGORITHM = 'HS256';

const toSeconds = (date) => Math.floor(date.getTime() / 1000);

/**
 * Creates the short-lived token that proves who the user is. Everyone can read
 * it, but only someone with the secret can make one.
 *
 * WHY the role is not inside: it could be 15 minutes old. The auth check reads
 * the current role from the database.
 *
 * @param {{ userId: number, tokenVersion: number, sessionId: string }} login
 * @param {string} secret
 * @param {Date} now
 * @returns {string}
 */
function createAccessToken({ userId, tokenVersion, sessionId }, secret, now) {
  return jwt.sign(
    {
      sub: String(userId),
      sid: sessionId,
      version: tokenVersion,
      iat: toSeconds(now),
    },
    secret,
    { algorithm: ALGORITHM, expiresIn: ACCESS_TOKEN_MINUTES * 60 },
  );
}

/**
 * @param {string} token
 * @param {string} secret
 * @param {Date} now
 * @returns {{ userId: number, tokenVersion: number, sessionId: string } | null} null when the token is changed, expired or not a token
 */
function readAccessToken(token, secret, now) {
  try {
    const { sub, sid, version } = jwt.verify(token, secret, {
      // WHY fixed: the token itself says which algorithm it uses, and an
      // attacker writes the token.
      algorithms: [ALGORITHM],
      clockTimestamp: toSeconds(now),
    });

    // WHY this check: Prisma ignores a condition that is undefined. A token
    // without a session would then pass the check for an open login.
    if (!sid) {
      return null;
    }

    return { userId: Number(sub), tokenVersion: version, sessionId: sid };
  } catch {
    return null;
  }
}

/** @returns {string} 64 random characters that nobody can guess */
function createRefreshToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * WHY not bcrypt: bcrypt protects short passwords that people choose. This token
 * is long and random, so a fast hash is safe, and the same token always gives
 * the same hash, so the database can search for it.
 *
 * @param {string} token
 * @returns {string}
 */
function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  readAccessToken,
};
