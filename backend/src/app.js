const cookieParser = require('cookie-parser');
const express = require('express');
const helmet = require('helmet');

const { errorHandler } = require('./middleware/errorHandler');
const { createAuthRoutes } = require('./routes/auth.routes');
const healthRoutes = require('./routes/health.routes');
const { createAuthService } = require('./services/auth.service');

/**
 * Builds the Express application.
 *
 * WHY a function: the server and the tests pass their own database, secret and
 * clock. It never calls listen(), so tests need no fixed port.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {string} needs.jwtSecret
 * @param {() => Date} [needs.now]
 * @returns {import('express').Express}
 */
function createApp({ prisma, jwtSecret, now = () => new Date() }) {
  const app = express();
  const authService = createAuthService({ prisma, jwtSecret, now });

  // Adds headers that switch on protections in the browser.
  app.use(helmet());
  app.use(express.json());
  app.use(cookieParser());

  // WHY one shared prefix: every backend URL starts with /api, so it can never
  // clash with a frontend page URL.
  app.use('/api', healthRoutes);
  app.use('/api/auth', createAuthRoutes(authService));

  // Must be last: it handles the errors of everything above.
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
