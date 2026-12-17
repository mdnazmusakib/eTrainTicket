const { createSimulatedRefund } = require('./adapters/refund/simulatedRefund');
const { createEventBus } = require('./events/eventBus');
const { createCache } = require('./lib/cache');
const { createMemoryWindowStore } = require('./lib/memoryWindowStore');
const { createEmailSender } = require('./lib/emailSender');
const { createRateLimiter } = require('./lib/rateLimiter');
const { createSeatLock } = require('./lib/seatLock');
const { createSmsSender } = require('./lib/smsSender');
const { createAdminService } = require('./services/admin.service');
const { createAuthService } = require('./services/auth.service');
const {
  createCounterRefundService,
} = require('./services/counterRefund.service');
const { createCounterService } = require('./services/counter.service');
const { createBookingService } = require('./services/booking.service');
const {
  createBookingLifecycle,
} = require('./services/bookingLifecycle.service');
const { createEmailOutboxService } = require('./services/emailOutbox.service');
const {
  createHolidayTrainService,
} = require('./services/holidayTrain.service');
const { createHealthService } = require('./services/health.service');
const { createExtraCoachService } = require('./services/extraCoach.service');
const { createFeedbackService } = require('./services/feedback.service');
const { createPaymentService } = require('./services/payment.service');
const { createOneTimeCodeService } = require('./services/oneTimeCode.service');
const { createProfileService } = require('./services/profile.service');
const {
  createRecentSearchService,
} = require('./services/recentSearch.service');
const {
  createSeatAvailabilityService,
} = require('./services/seatAvailability.service');
const { createRefundService } = require('./services/refund.service');
const { createSeatSale } = require('./services/seatSale.service');
const { createSeatNoticeService } = require('./services/seatNotice.service');
const { createSeatUpgradeService } = require('./services/seatUpgrade.service');
const { createSeatMapService } = require('./services/seatMap.service');
const { createTicketService } = require('./services/ticket.service');
const { createTrainInfoService } = require('./services/trainInfo.service');
const {
  createTripCancellationService,
} = require('./services/tripCancellation.service');
const { createTteService } = require('./services/tte.service');
const { createTripSearchService } = require('./services/tripSearch.service');
const {
  createVerificationService,
} = require('./services/verification.service');

/**
 * Builds all services and connects them. WHY one place: the server, the tests and
 * the browser tests use the same parts, and pass only another database, mailer or
 * clock (AD-03).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {string} needs.jwtSecret
 * @param {import('./lib/mailer').Mailer} needs.mailer
 * @param {import('./lib/rateLimiter').WindowStore} needs.windowStore remembers the last requests for the rate limits
 * @param {import('./lib/cache').CacheStore} needs.cacheStore keeps answers that are used often
 * @param {import('./lib/seatLock').LockStore} needs.lockStore keeps the short seat locks
 * @param {ReturnType<import('./adapters/payment/createPaymentGateways').createPaymentGateways>} needs.paymentGateways the payment companies
 * @param {ReturnType<typeof createSimulatedRefund>} [needs.refundGateway] sends money back
 * @param {string} needs.websiteUrl for links in emails
 * @param {() => Date} [needs.now]
 */
function createServices({
  prisma,
  jwtSecret,
  mailer,
  windowStore,
  cacheStore,
  lockStore,
  paymentGateways,
  refundGateway = createSimulatedRefund(),
  websiteUrl,
  now = () => new Date(),
}) {
  const events = createEventBus();
  const emailSender = createEmailSender({ prisma, mailer, now });
  const smsSender = createSmsSender({ prisma, now });
  const rateLimiter = createRateLimiter({
    store: windowStore,
    fallbackStore: createMemoryWindowStore(),
    now,
  });
  // For the general limit of each user (R15.2). WHY in memory: it runs for every
  // request, and one hit costs 5 Redis commands. The free plan would be empty after
  // 100,000 requests. It looks back only one minute, so a restart hardly matters.
  const requestStore = createMemoryWindowStore();
  const requestLimiter = createRateLimiter({
    store: requestStore,
    fallbackStore: requestStore,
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
    emailSender,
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
    emailSender,
    smsSender,
    rateLimiter,
    oneTimeCodeService,
    authService,
    now,
  });
  const adminService = createAdminService({ prisma });
  const cache = createCache({ store: cacheStore });
  const feedbackService = createFeedbackService({ prisma, now });
  const trainInfoService = createTrainInfoService({
    prisma,
    cache,
    feedbackService,
    now,
  });
  const seatAvailabilityService = createSeatAvailabilityService({
    prisma,
    now,
  });
  const tripSearchService = createTripSearchService({
    prisma,
    cache,
    trainInfoService,
    seatAvailabilityService,
    feedbackService,
    now,
  });

  const recentSearchService = createRecentSearchService({
    prisma,
    trainInfoService,
    now,
  });

  const bookingLifecycle = createBookingLifecycle({ prisma, events, now });
  const seatSale = createSeatSale({
    prisma,
    seatLock: createSeatLock({ store: lockStore }),
    now,
  });
  const bookingService = createBookingService({
    prisma,
    seatSale,
    bookingLifecycle,
    events,
    now,
  });
  const seatUpgradeService = createSeatUpgradeService({
    prisma,
    events,
    smsSender,
    now,
  });
  const paymentService = createPaymentService({
    prisma,
    bookingLifecycle,
    seatUpgradeService,
    gateways: paymentGateways,
    events,
    rateLimiter,
    now,
  });
  const refundService = createRefundService({
    prisma,
    bookingLifecycle,
    oneTimeCodeService,
    smsSender,
    refundGateway,
    events,
    now,
  });
  const tripCancellationService = createTripCancellationService({
    prisma,
    bookingLifecycle,
    smsSender,
    events,
    now,
  });
  const extraCoachService = createExtraCoachService({
    prisma,
    bookingLifecycle,
    events,
    now,
  });
  const holidayTrainService = createHolidayTrainService({
    prisma,
    bookingLifecycle,
    events,
    now,
  });
  const seatMapService = createSeatMapService({
    prisma,
    bookingLifecycle,
    seatAvailabilityService,
    now,
  });

  const counterService = createCounterService({
    prisma,
    seatSale,
    bookingLifecycle,
    events,
    now,
  });
  const counterRefundService = createCounterRefundService({
    prisma,
    bookingLifecycle,
    events,
    now,
  });
  const ticketService = createTicketService({ prisma, now });
  const seatNoticeService = createSeatNoticeService({
    prisma,
    seatUpgradeService,
    smsSender,
    now,
  });
  const emailOutboxService = createEmailOutboxService({
    prisma,
    emailSender,
    websiteUrl,
    now,
  });
  const tteService = createTteService({
    prisma,
    seatUpgradeService,
    now,
  });

  return {
    adminService,
    authService,
    bookingLifecycle,
    bookingService,
    counterService,
    counterRefundService,
    emailOutboxService,
    events,
    extraCoachService,
    holidayTrainService,
    feedbackService,
    healthService: createHealthService({ prisma }),
    paymentGateways,
    paymentService,
    profileService,
    rateLimiter,
    requestLimiter,
    recentSearchService,
    refundService,
    seatMapService,
    seatNoticeService,
    seatUpgradeService,
    ticketService,
    trainInfoService,
    tripCancellationService,
    tripSearchService,
    tteService,
    verificationService,
  };
}

module.exports = { createServices };
