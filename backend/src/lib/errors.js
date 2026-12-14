/**
 * An error that the user may see. Services throw it, and the errorHandler
 * middleware turns it into an HTTP answer. So services never need req or res.
 */
class AppError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} code fixed name for programs, for example WRONG_LOGIN
   * @param {string} message simple sentence for people
   * @param {Record<string, string>} [details] field name -> what is wrong with it
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

class ValidationError extends AppError {
  /** @param {Record<string, string>} details */
  constructor(details) {
    super(400, 'INVALID_INPUT', 'Some fields are not correct.', details);
  }
}

class UnauthorizedError extends AppError {
  constructor(code = 'NOT_LOGGED_IN', message = 'Please log in.') {
    super(401, code, message);
  }
}

class ForbiddenError extends AppError {
  constructor() {
    super(403, 'FORBIDDEN', 'You are not allowed to do this.');
  }
}

class ConflictError extends AppError {
  /**
   * @param {string} code
   * @param {string} message
   * @param {Record<string, string>} [details]
   */
  constructor(code, message, details) {
    super(409, code, message, details);
  }
}

module.exports = {
  AppError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
};
