const bcrypt = require('bcrypt');

// WHY 12: each step up doubles the work. It is slow for an attacker who tries
// millions of passwords, and still fine for one login.
const COST = 12;

/**
 * @param {string} password at most 72 bytes; bcrypt ignores the rest
 * @returns {Promise<string>} the hash, with a random salt inside it
 */
function hashPassword(password) {
  return bcrypt.hash(password, COST);
}

/** The hash of a random text that nobody knows. It protects nothing. */
const FAKE_HASH =
  '$2b$12$4se7SUFd1jzySAptvxFfuOqf8a04AnBqevxFue8NfLk1/j3y14vmG';

/**
 * WHY a fake hash when there is no user: the slow check must always run.
 * Otherwise a fast answer tells that the phone number is not registered.
 *
 * @param {string} password
 * @param {string} [passwordHash]
 * @returns {Promise<boolean>} always false without a hash
 */
async function isCorrectPassword(password, passwordHash) {
  const isEqual = await bcrypt.compare(password, passwordHash ?? FAKE_HASH);

  return isEqual && passwordHash !== undefined;
}

module.exports = { hashPassword, isCorrectPassword };
