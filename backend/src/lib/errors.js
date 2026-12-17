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
  constructor(code = 'FORBIDDEN', message = 'You are not allowed to do this.') {
    super(403, code, message);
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

class NotFoundError extends AppError {
  /** @param {string} message */
  constructor(message) {
    super(404, 'NOT_FOUND', message);
  }
}

class WrongPasswordError extends AppError {
  constructor() {
    // WHY not 401: the user is logged in. A 401 tells the frontend to log in again.
    super(400, 'WRONG_PASSWORD', 'The current password is wrong.', {
      currentPassword: 'is wrong',
    });
  }
}

class WrongCodeError extends AppError {
  constructor() {
    // WHY one message: it does not tell a guesser if a code was only too late.
    super(
      400,
      'WRONG_CODE',
      'The code is wrong or no longer works. You can ask for a new one.',
    );
  }
}

class TooManyRequestsError extends AppError {
  /** @param {number} retryAfterSeconds */
  constructor(retryAfterSeconds) {
    super(
      429,
      'TOO_MANY_REQUESTS',
      `Too many tries. Please wait ${retryAfterSeconds} seconds.`,
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

class EmailNotSentError extends AppError {
  constructor() {
    super(
      503,
      'EMAIL_NOT_SENT',
      'The email could not be sent. Please try again later.',
    );
  }
}

class PaymentNotStartedError extends AppError {
  /** @param {string} company its name for people */
  constructor(company) {
    super(
      503,
      'PAYMENT_NOT_STARTED',
      `${company} does not answer right now. You were not charged, and your seats are still held. Please try again, or choose another payment company.`,
    );
  }
}

/**
 * A booking wants its seats back, but they are gone. Only for our own code: the
 * payment gives the money back then.
 */
class SeatsGoneError extends Error {}

/**
 * A payment company is down or cannot be reached. Only for our own code. A
 * company that answers "no" is not down, so that is a normal Error.
 */
class NoAnswerError extends Error {}

module.exports = {
  AppError,
  ConflictError,
  EmailNotSentError,
  ForbiddenError,
  NoAnswerError,
  NotFoundError,
  PaymentNotStartedError,
  SeatsGoneError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
  WrongCodeError,
  WrongPasswordError,
};
