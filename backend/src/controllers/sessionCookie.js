const { REFRESH_TOKEN_DAYS } = require('../config/business');

const COOKIE_NAME = 'refreshToken';

const COOKIE_OPTIONS = {
  // JavaScript in the page cannot read it, so an injected script cannot steal it.
  httpOnly: true,
  // Only over HTTPS. Browsers make an exception for localhost.
  secure: true,
  // Other websites cannot send requests with this cookie, except normal links.
  sameSite: 'lax',
  // The browser sends it only to the login endpoints.
  path: '/api/auth',
};

/**
 * Answers with a login. The refresh token goes only into the cookie, never into
 * the JSON.
 *
 * @param {import('express').Response} res
 * @param {{ accessToken: string, refreshToken: string, user: object }} session
 */
function sendSession(res, { refreshToken, ...session }) {
  res.cookie(COOKIE_NAME, refreshToken, {
    ...COOKIE_OPTIONS,
    maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
  });
  // The answer has an access token.
  res.set('Cache-Control', 'no-store');
  res.status(200).json(session);
}

/**
 * @param {import('express').Request} req
 * @returns {string | undefined}
 */
function readRefreshToken(req) {
  const value = req.cookies[COOKIE_NAME];

  // cookie-parser turns a value that starts with "j:" into an object.
  return typeof value === 'string' ? value : undefined;
}

/** @param {import('express').Response} res */
function clearSession(res) {
  res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
}

module.exports = { clearSession, readRefreshToken, sendSession };
