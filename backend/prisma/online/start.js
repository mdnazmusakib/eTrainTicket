const { readOnlineSettings } = require('./settings');

// Starts the server on this PC with the online database, to try it before it is
// really online. All other settings still come from backend/.env.
process.env.DATABASE_URL = readOnlineSettings().appUrl;
console.log('This server uses the ONLINE database.');

require('../../src/server');
