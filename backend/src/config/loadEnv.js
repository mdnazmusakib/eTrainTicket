const fs = require('node:fs');
const path = require('node:path');

const ENV_FILE = path.join(__dirname, '..', '..', '.env');

/**
 * Copies the settings in backend/.env into process.env.
 *
 * WHY a missing file is fine: GitHub Actions and hosting services set real
 * environment variables and have no .env file. A variable that already exists
 * is never replaced by the file.
 *
 * @returns {void}
 */
function loadEnv() {
  if (fs.existsSync(ENV_FILE)) {
    process.loadEnvFile(ENV_FILE);
  }
}

module.exports = { loadEnv };
