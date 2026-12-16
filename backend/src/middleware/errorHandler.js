const { AppError } = require('../lib/errors');
const { logger } = require('../lib/logger');

/** Errors that Express itself finds while it reads the request body. */
const BODY_ERRORS = {
  'entity.parse.failed': new AppError(
    400,
    'INVALID_JSON',
    'The request body is not valid JSON.',
  ),
  'entity.too.large': new AppError(
    413,
    'BODY_TOO_LARGE',
    'The request body is too large.',
  ),
};

/**
 * Turns every error into the same JSON shape. It must be the last app.use().
 *
 * WHY four parameters, although next is not used: this is how Express
 * recognises an error handler.
 *
 * @type {import('express').ErrorRequestHandler}
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
  const knownError =
    error instanceof AppError ? error : BODY_ERRORS[error.type];

  if (knownError) {
    const { status, code, message, details, retryAfterSeconds } = knownError;
    if (retryAfterSeconds) {
      // The standard header that tells programs how long to wait (R15.2).
      res.set('Retry-After', String(retryAfterSeconds));
    }
    res.status(status).json({ error: { code, message, details } });
    return;
  }

  // A bug or a broken database. The details are for us, not for the user.
  logger.error(error);
  res.status(500).json({
    error: { code: 'SERVER_ERROR', message: 'Something went wrong.' },
  });
}

module.exports = { errorHandler };
