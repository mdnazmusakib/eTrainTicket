/** Personal data and secrets -> what the log shows instead (DB5). */
const HIDDEN = [
  // The password inside an address like postgresql://user:password@host.
  [/:\/\/[^\s/@]+@/g, '://[hidden]@'],
  [/[^\s@"'`<>()=,;:]+@[^\s@"'`<>()=,;:]+\.[a-z]{2,}/gi, '[email]'],
  // Our login tokens (JWT) always start like this.
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]'],
  // Phone numbers (11 digits) and NID numbers (10, 13 or 17 digits).
  [/(?<!\w)\+?\d{10,17}(?!\w)/g, '[number]'],
];

const hide = (text) =>
  HIDDEN.reduce(
    (result, [pattern, mark]) => result.replace(pattern, mark),
    text,
  );

/**
 * WHY not the whole error: the errors of the database have the values of the
 * request inside (names, phone numbers), in "meta", in "cause" and in the first
 * lines of the message. The last line says what went wrong.
 *
 * @param {Error} error
 */
function describeError({ name, code, message, stack }) {
  const lines = message.trim().split('\n');
  const reason = name.startsWith('PrismaClient') ? lines.at(-1) : message;
  const places = (stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line));

  return [`${name}${code ? ` (${code})` : ''}: ${reason}`, ...places].join(
    '\n',
  );
}

/**
 * @param {'log' | 'warn' | 'error'} method of the console
 * @returns {(...parts: unknown[]) => void}
 */
const write =
  (method) =>
  (...parts) =>
    console[method](
      ...parts.map((part) =>
        hide(part instanceof Error ? describeError(part) : String(part)),
      ),
    );

/**
 * The only way to write a log in src/. ESLint does not allow "console" there.
 *
 * WHY here and not at each call: one forgotten place would be enough to show the
 * data of a user to everybody who may read the logs.
 *
 * @example logger.error('Booking 7 could not be ended:', error)
 */
const logger = {
  info: write('log'),
  warn: write('warn'),
  error: write('error'),
};

module.exports = { logger };
