const cookieParser = require('cookie-parser');
const express = require('express');
const helmet = require('helmet');

const { NotFoundError } = require('./lib/errors');
const { createAuth } = require('./middleware/auth');
const { createClientIp } = require('./middleware/clientIp');
const { errorHandler } = require('./middleware/errorHandler');
const { createAdminRoutes } = require('./routes/admin.routes');
const { createAuthRoutes } = require('./routes/auth.routes');
const { createBookingRoutes } = require('./routes/booking.routes');
const { createCounterRoutes } = require('./routes/counter.routes');
const { createHealthRoutes } = require('./routes/health.routes');
const { createOrganizerRoutes } = require('./routes/organizer.routes');
const { createPaymentRoutes } = require('./routes/payment.routes');
const { createProfileRoutes } = require('./routes/profile.routes');
const { createRecentSearchRoutes } = require('./routes/recentSearch.routes');
const { createTestGatewayRoutes } = require('./routes/testGateway.routes');
const { createTicketRoutes } = require('./routes/ticket.routes');
const { createTteRoutes } = require('./routes/tte.routes');
const { createTravelRoutes } = require('./routes/travel.routes');

/**
 * Builds the Express application. It never calls listen(), so tests need no fixed
 * port.
 *
 * @param {ReturnType<import('./container').createServices>} services
 * @param {{ originSecret?: string | null, commit?: string | null }} [settings]
 * @returns {import('express').Express}
 */
function createApp(
  {
    adminService,
    authService,
    bookingService,
    counterRefundService,
    counterService,
    extraCoachService,
    holidayTrainService,
    feedbackService,
    healthService,
    paymentGateways,
    paymentService,
    profileService,
    rateLimiter,
    requestLimiter,
    recentSearchService,
    refundService,
    seatMapService,
    seatUpgradeService,
    ticketService,
    trainInfoService,
    tripCancellationService,
    tripSearchService,
    tteService,
    verificationService,
  },
  { originSecret = null, commit = null } = {},
) {
  const app = express();

  // Adds headers that switch on protections in the browser.
  app.use(helmet());
  // Before all routes: their limits need the address.
  app.use(createClientIp(originSecret));
  app.use(express.json());
  app.use(cookieParser());

  // One check for all pages behind a login. It also counts the requests of the user.
  const auth = createAuth(authService, requestLimiter);

  // WHY one shared prefix: every backend URL starts with /api, so it can never
  // clash with a frontend page URL.
  app.use('/api', createHealthRoutes({ healthService, commit }));
  app.use(
    '/api/auth',
    createAuthRoutes({ auth, authService, verificationService, rateLimiter }),
  );
  app.use(
    '/api/admin',
    createAdminRoutes({
      auth,
      adminService,
      feedbackService,
      tripCancellationService,
    }),
  );
  app.use(
    '/api/organizer',
    createOrganizerRoutes({
      auth,
      extraCoachService,
      holidayTrainService,
      tripCancellationService,
    }),
  );
  app.use(
    '/api/counter',
    createCounterRoutes({
      auth,
      counterRefundService,
      counterService,
      rateLimiter,
      seatMapService,
      tripSearchService,
    }),
  );
  app.use('/api/tte', createTteRoutes({ auth, rateLimiter, tteService }));
  app.use('/api', createProfileRoutes({ auth, profileService }));
  app.use(
    '/api',
    createTravelRoutes({
      auth,
      seatMapService,
      trainInfoService,
      tripSearchService,
      rateLimiter,
    }),
  );

  app.use(
    '/api/recent-searches',
    createRecentSearchRoutes({ auth, recentSearchService }),
  );

  app.use(
    '/api/bookings',
    createBookingRoutes({
      auth,
      bookingService,
      feedbackService,
      paymentService,
      rateLimiter,
      refundService,
      seatUpgradeService,
    }),
  );

  app.use(
    '/api/tickets',
    createTicketRoutes({ auth, ticketService, rateLimiter }),
  );

  app.use('/api/payments', createPaymentRoutes({ paymentService }));

  // Only our own test page has buttons. A real payment company has its own page.
  if (paymentGateways.TEST) {
    app.use(
      '/api/test-gateway',
      createTestGatewayRoutes({
        paymentGateway: paymentGateways.TEST,
        paymentService,
      }),
    );
  }

  // No route above has answered. Without this, Express answers with an HTML page,
  // which programs cannot read.
  app.use('/api', () => {
    throw new NotFoundError('This address does not exist.');
  });

  // Must be last: it handles the errors of everything above.
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
