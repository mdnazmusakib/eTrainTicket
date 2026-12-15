const cookieParser = require('cookie-parser');
const express = require('express');
const helmet = require('helmet');

const { createCache } = require('./lib/cache');
const { createMemoryWindowStore } = require('./lib/memoryWindowStore');
const { createRateLimiter } = require('./lib/rateLimiter');
const { createSeatLock } = require('./lib/seatLock');
const { createSmsSender } = require('./lib/smsSender');
const { errorHandler } = require('./middleware/errorHandler');
const { createAdminRoutes } = require('./routes/admin.routes');
const { createAuthRoutes } = require('./routes/auth.routes');
const { createBookingRoutes } = require('./routes/booking.routes');
const healthRoutes = require('./routes/health.routes');
const { createProfileRoutes } = require('./routes/profile.routes');
const { createRecentSearchRoutes } = require('./routes/recentSearch.routes');
const { createTravelRoutes } = require('./routes/travel.routes');
const { createAdminService } = require('./services/admin.service');
const { createAuthService } = require('./services/auth.service');
const { createBookingService } = require('./services/booking.service');
const {
  createBookingLifecycle,
} = require('./services/bookingLifecycle.service');
const { createOneTimeCodeService } = require('./services/oneTimeCode.service');
const { createProfileService } = require('./services/profile.service');
const {
  createRecentSearchService,
} = require('./services/recentSearch.service');
const {
  createSeatAvailabilityService,
} = require('./services/seatAvailability.service');
const { createSeatMapService } = require('./services/seatMap.service');
const { createTrainInfoService } = require('./services/trainInfo.service');
const { createTripSearchService } = require('./services/tripSearch.service');
const {
  createVerificationService,
} = require('./services/verification.service');

/**
 * Builds the Express application.
 *
 * WHY a function: the server and the tests pass their own database, secret,
 * mailer and clock. It never calls listen(), so tests need no fixed port.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {string} needs.jwtSecret
 * @param {import('./lib/mailer').Mailer} needs.mailer
 * @param {import('./lib/rateLimiter').WindowStore} needs.windowStore remembers the last requests for the rate limits
 * @param {import('./lib/cache').CacheStore} needs.cacheStore keeps answers that are used often
 * @param {import('./lib/seatLock').LockStore} needs.lockStore keeps the short seat locks
 * @param {() => Date} [needs.now]
 * @returns {import('express').Express}
 */
function createApp({
  prisma,
  jwtSecret,
  mailer,
  windowStore,
  cacheStore,
  lockStore,
  now = () => new Date(),
}) {
  const app = express();
  const rateLimiter = createRateLimiter({
    store: windowStore,
    fallbackStore: createMemoryWindowStore(),
    now,
  });
  const oneTimeCodeService = createOneTimeCodeService({
    prisma,
    secret: jwtSecret,
    now,
    rateLimiter,
  });
  const verificationService = createVerificationService({
    prisma,
    mailer,
    oneTimeCodeService,
  });
  const authService = createAuthService({
    prisma,
    jwtSecret,
    now,
    rateLimiter,
    verificationService,
  });
  const profileService = createProfileService({
    prisma,
    mailer,
    smsSender: createSmsSender({ prisma, now }),
    rateLimiter,
    oneTimeCodeService,
    authService,
  });
  const adminService = createAdminService({ prisma });
  const cache = createCache({ store: cacheStore });
  const trainInfoService = createTrainInfoService({ prisma, cache });
  const seatAvailabilityService = createSeatAvailabilityService({
    prisma,
    now,
  });
  const tripSearchService = createTripSearchService({
    prisma,
    cache,
    trainInfoService,
    seatAvailabilityService,
    now,
  });

  const recentSearchService = createRecentSearchService({
    prisma,
    trainInfoService,
    now,
  });

  const bookingLifecycle = createBookingLifecycle({ prisma, now });
  const bookingService = createBookingService({
    prisma,
    seatLock: createSeatLock({ store: lockStore }),
    bookingLifecycle,
    now,
  });
  const seatMapService = createSeatMapService({
    prisma,
    bookingLifecycle,
    seatAvailabilityService,
  });

  // Adds headers that switch on protections in the browser.
  app.use(helmet());
  app.use(express.json());
  app.use(cookieParser());

  // WHY one shared prefix: every backend URL starts with /api, so it can never
  // clash with a frontend page URL.
  app.use('/api', healthRoutes);
  app.use(
    '/api/auth',
    createAuthRoutes({ authService, verificationService, rateLimiter }),
  );
  app.use('/api/admin', createAdminRoutes({ authService, adminService }));
  app.use('/api', createProfileRoutes({ authService, profileService }));
  app.use(
    '/api',
    createTravelRoutes({
      authService,
      seatMapService,
      trainInfoService,
      tripSearchService,
      rateLimiter,
    }),
  );

  app.use(
    '/api/recent-searches',
    createRecentSearchRoutes({ authService, recentSearchService }),
  );

  app.use(
    '/api/bookings',
    createBookingRoutes({ authService, bookingService, rateLimiter }),
  );

  // Must be last: it handles the errors of everything above.
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
