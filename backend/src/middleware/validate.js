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
 * Checks the input before the controller runs. Wrong input ends here with 400,
 * so controllers and services only see correct data.
 *
 * @param {import('zod').ZodType} schema
 * @param {'body' | 'headers' | 'params' | 'query'} [source] which part of the request
 * @returns {import('express').RequestHandler}
 */
function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      throw new ValidationError(toDetails(result.error.issues));
    }

    if (source === 'body') {
      // The cleaned copy: for example, the email is now lower case.
      req.body = result.data;
    }
    next();
  };
}

module.exports = { validate };
