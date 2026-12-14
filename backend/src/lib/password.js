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

/**
 * @param {string} password
 * @param {string} passwordHash
 * @returns {Promise<boolean>}
 */
function isCorrectPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

module.exports = { hashPassword, isCorrectPassword };
