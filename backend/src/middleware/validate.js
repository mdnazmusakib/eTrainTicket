const { ValidationError } = require('../lib/errors');

/** Turns Zod's list of problems into { field: 'first problem' }. */
function toDetails(issues) {
  const details = {};

  for (const { code, keys, path, message } of issues) {
    const isUnknownField = code === 'unrecognized_keys';
    const fields = isUnknownField ? keys : [path[0] ?? 'body'];

    for (const field of fields) {
      details[field] ??= isUnknownField ? 'is not allowed' : message;
    }
  }

  return details;
}

/**
 * Checks the request body before the controller runs. Wrong input ends here
 * with 400, so controllers and services only see correct data.
 *
 * @param {import('zod').ZodType} schema
 * @returns {import('express').RequestHandler}
 */
function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      throw new ValidationError(toDetails(result.error.issues));
    }

    // The cleaned copy: for example, the email is now lower case.
    req.body = result.data;
    next();
  };
}

module.exports = { validate };
