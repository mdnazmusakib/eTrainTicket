const jwt = require('jsonwebtoken');
const request = require('supertest');

const {
  NOON,
  TOMORROW,
  findCoaches,
  markAsPaid,
  prepareTrips,
} = require('../helpers/bookings');
const { JWT_SECRET, createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer, createToken, insertUser } = require('../helpers/testUsers');

/**
 * Who may use which address. Add every new route here too.
 *
 * ":id" becomes the booking of the owner, ":tripId" its trip.
 */
const PUBLIC = [
  ['GET', '/health'],
  ['GET', '/health/ready'],
  ['POST', '/auth/register'],
  ['POST', '/auth/login'],
  ['POST', '/auth/refresh'],
  ['POST', '/auth/logout'],
  ['GET', '/stations'],
  ['GET', '/coach-classes'],
  ['GET', '/coach-classes/:code/layout'],
  ['GET', '/trains'],
  ['GET', '/trains/:number'],
  ['GET', '/payments/providers'],
  // The payment company and the browser that comes back from it have no login.
  ['GET', '/payments/:tranId/return/:result'],
  ['POST', '/payments/:tranId/message'],
  // Only on a PC, never online.
  ['GET', '/test-gateway/payments/:tranId'],
  ['POST', '/test-gateway/payments/:tranId'],
];
const LOGGED_IN = [
  ['POST', '/auth/verify-email'],
  ['POST', '/auth/verify-email/resend'],
  ['GET', '/auth/me'],
  ['PATCH', '/profile'],
  ['POST', '/profile/email'],
  ['POST', '/profile/email/confirm'],
  ['POST', '/profile/phone'],
  ['POST', '/profile/phone/confirm'],
  ['PUT', '/profile/password'],
  ['GET', '/sms'],
  ['GET', '/emails'],
  ['GET', '/trips'],
  ['GET', '/trips/:tripId/seat-map'],
  ['GET', '/recent-searches'],
  ['POST', '/recent-searches'],
  ['GET', '/tickets/:pnr'],
  ['GET', '/bookings'],
  ['POST', '/bookings'],
  ['POST', '/bookings/standing'],
  ['GET', '/bookings/past'],
];
/** Only the owner of the booking, so nobody else, also not the staff. */
const OWNER = [
  ['GET', '/bookings/:id'],
  ['POST', '/bookings/:id/payments', { provider: 'TEST' }],
  ['POST', '/bookings/:id/release'],
  ['GET', '/bookings/:id/upgrade'],
  ['POST', '/bookings/:id/upgrade'],
  ['POST', '/bookings/:id/upgrade/release'],
  ['POST', '/bookings/:id/upgrade/payments', { provider: 'TEST' }],
  ['POST', '/bookings/:id/cancel/code'],
  ['POST', '/bookings/:id/cancel', { code: '123456', refundPaisa: 0 }],
  ['POST', '/bookings/:id/feedback', { stars: 1 }],
];
const STAFF = {
  ADMIN: [
    ['GET', '/admin/users'],
    ['PATCH', '/admin/users/:userId/role'],
    ['GET', '/admin/trips'],
    ['POST', '/admin/trips/:tripId/cancel'],
    ['GET', '/admin/feedback'],
  ],
  ORGANIZER: [
    ['GET', '/organizer/extra-coaches'],
    ['POST', '/organizer/extra-coaches'],
    ['DELETE', '/organizer/extra-coaches/:planId'],
    ['GET', '/organizer/holiday-trains'],
    ['GET', '/organizer/holiday-trains/preview'],
    ['POST', '/organizer/holiday-trains'],
    ['DELETE', '/organizer/holiday-trains/:number'],
    ['GET', '/organizer/trips'],
    ['POST', '/organizer/trips/:tripId/cancel'],
  ],
  COUNTER_STAFF: [
    ['GET', '/counter/trips'],
    ['GET', '/counter/trips/:tripId/seat-map'],
    ['GET', '/counter/sales'],
    ['POST', '/counter/sales'],
    ['POST', '/counter/sales/standing'],
    ['GET', '/counter/sales/:id'],
    ['POST', '/counter/tickets/find'],
    ['POST', '/counter/tickets/cancel'],
    ['POST', '/counter/tickets/pay-refund'],
  ],
  TTE: [
    ['GET', '/tte/cash'],
    ['GET', '/tte/trips'],
    ['GET', '/tte/trips/:tripId'],
    ['GET', '/tte/trips/:tripId/coaches/:coachId'],
    ['GET', '/tte/trips/:tripId/standing/:id/seats'],
    ['POST', '/tte/trips/:tripId/tickets/find'],
    ['POST', '/tte/trips/:tripId/upgrades'],
  ],
};
const ALL_STAFF = Object.values(STAFF).flat();
const PRIVATE = [...LOGGED_IN, ...OWNER, ...ALL_STAFF];
const ROLES = ['USER', ...Object.keys(STAFF)];

describe('every address of the API (R1.7, R15.2)', () => {
  let prisma;
  let app;
  let users;
  let ids;

  const toUrl = (path) =>
    `/api${path.replace(/:(\w+)/g, (_, name) => ids[name])}`;

  /** Sends a request, as this role or as a guest. */
  const send = ([method, path, body], authorization, url = toUrl(path)) => {
    const call = request(app)[method.toLowerCase()](url);
    call.set('Idempotency-Key', 'attack-key-12345678');
    if (authorization) {
      call.set('Authorization', authorization);
    }
    return method === 'GET' ? call : call.send(body ?? {});
  };
  const as = (role) => bearer(users[role].id, NOON);

  async function prepare() {
    await prepareTrips(prisma);
    users = {};
    for (const [index, role] of [...ROLES, 'OWNER'].entries()) {
      users[role] = await insertUser(prisma, {
        name: 'Test Person',
        email: `person${index}@example.com`,
        phone: `0170000000${index}`,
        nid: `500000000${index}`,
        role: role === 'OWNER' ? 'USER' : role,
      });
    }
  }

  beforeAll(async () => {
    prisma = createTestClient();
    await prepare();
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    ({ app } = createTestApp({ prisma, now: () => NOON }));
    const trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
    const { body } = await send(
      [
        'POST',
        '/bookings',
        {
          tripId: trip.tripId,
          from: 'CGP',
          to: 'DAC',
          class: 'SHOVAN',
          seats: [{ coachId: trip.coaches[0].id, seatNumber: 1 }],
        },
      ],
      as('OWNER'),
    );
    const { pnr } = await markAsPaid(prisma, body.booking.id);
    ids = {
      id: body.booking.id,
      tripId: trip.tripId,
      coachId: trip.coaches[0].id,
      userId: users.OWNER.id,
      planId: 1,
      number: 703,
      code: 'SHOVAN',
      pnr,
      tranId: 'unknown-payment',
      result: 'success',
    };
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('needs a login, except for the public ones', async () => {
    for (const route of PRIVATE) {
      const { status } = await send(route);
      expect([...route.slice(0, 2), status]).toEqual([
        ...route.slice(0, 2),
        401,
      ]);
    }
  });

  it('refuses tokens that we have not made', async () => {
    const login = jwt.decode(createToken(users.ADMIN.id, NOON));
    const attacks = {
      'without a signature': jwt.sign(login, null, { algorithm: 'none' }),
      'another secret': jwt.sign(login, 'x'.repeat(40)),
      'another algorithm': jwt.sign(login, JWT_SECRET, { algorithm: 'HS512' }),
      'too old': createToken(
        users.ADMIN.id,
        new Date(NOON.getTime() - 16 * 60_000),
      ),
      'another user in a signed token': (() => {
        const [head, , signature] = createToken(users.USER.id, NOON).split('.');
        const body = Buffer.from(
          JSON.stringify({ ...login, sub: String(users.ADMIN.id) }),
        ).toString('base64url');
        return [head, body, signature].join('.');
      })(),
    };

    for (const [attack, token] of Object.entries(attacks)) {
      const { status } = await send(['GET', '/auth/me'], `Bearer ${token}`);
      expect([attack, status]).toEqual([attack, 401]);
    }
  });

  it.each(Object.keys(STAFF))(
    'the pages of %s are closed for all others',
    async (owner) => {
      for (const role of ROLES.filter((one) => one !== owner)) {
        for (const route of STAFF[owner]) {
          const { status } = await send(route, as(role));
          expect([role, route[1], status]).toEqual([role, route[1], 403]);
        }
      }
    },
  );

  it('nobody can use the booking of somebody else, and nothing changes', async () => {
    const read = () =>
      prisma.booking.findUnique({
        where: { id: ids.id },
        include: { seats: true, payments: true, upgrades: true },
      });
    const before = await read();

    for (const role of ROLES) {
      for (const route of OWNER) {
        const { status } = await send(route, as(role));
        expect([role, route[1], status]).toEqual([role, route[1], 404]);
      }
    }
    expect(await read()).toEqual(before);
    // The owner must not get a code or a message because of a stranger.
    expect(await prisma.smsLog.count()).toBe(0);
    expect(await prisma.emailOutbox.count()).toBe(0);
    expect(await prisma.otpCode.count()).toBe(0);
  });

  describe('strange input never breaks the server', () => {
    const BAD_IDS = [
      '0',
      '-1',
      '1.5',
      '99999999999',
      "1'--",
      '%00',
      '%',
      '%ff',
      '[]',
      'x'.repeat(5_000),
    ];
    const BAD_VALUES = [
      null,
      -1,
      1.5,
      1e308,
      2 ** 31,
      true,
      '',
      'bad \0 sign',
      '\ud800',
      'x'.repeat(50_000),
      '0000-00-00',
      '0001-01-01',
      '9999-12-31',
      '2026-02-30',
      [],
      [null],
      {},
    ];
    const DEEP = JSON.parse(`${'['.repeat(500)}${']'.repeat(500)}`);
    const BAD_BODIES = [
      null,
      [],
      'text',
      { __proto__: { role: 'ADMIN' } },
      { role: 'ADMIN', isVerified: true, id: 1 },
      {
        tripId: { $gt: 0 },
        seats: DEEP,
        phone: ['01700000000'],
        code: { not: '' },
        pnr: '\0',
        nid: 1234567890,
        name: '\0',
        reason: 'why not \0',
      },
    ];

    it('in the address', async () => {
      const routes = [...PUBLIC, ...PRIVATE];
      for (const route of routes.filter(([, path]) => path.includes(':'))) {
        for (const bad of BAD_IDS) {
          const url = `/api${route[1].replace(/:\w+/g, bad)}`;
          const { status } = await send(route, as(getRole(route)), url);
          expect([url, status < 500]).toEqual([url, true]);
        }
      }
    });

    it('in the search part of the address', async () => {
      const fields = ['date', 'from', 'to', 'train', 'after', 'phone', 'q'];
      const valid = { date: TOMORROW, from: 'CGP', to: 'DAC' };
      const routes = [...PUBLIC, ...PRIVATE];
      for (const route of routes.filter(([method]) => method === 'GET')) {
        for (const field of fields) {
          ({ app } = createTestApp({ prisma, now: () => NOON }));
          for (const bad of ['%00', '%', '%ff', '-1', '9999-12-31', '[]']) {
            const others = new URLSearchParams({ ...valid, [field]: '' });
            others.delete(field);
            const url = `${toUrl(route[1])}?${others}&${field}=${bad}`;
            const { status } = await send(route, as(getRole(route)), url);
            expect([url, status < 500]).toEqual([url, true]);
          }
        }
      }
    });

    it('in one field, when all others are right', async () => {
      const seat = { coachId: ids.coachId, seatNumber: 2 };
      const journey = { tripId: ids.tripId, from: 'CGP', to: 'DAC' };
      const customer = {
        name: 'Salma Khatun',
        phone: '01711111111',
        nid: '9876543210',
      };
      const password = 'river-boat-42';
      const period = { firstDate: TOMORROW, lastDate: TOMORROW };
      const bodies = {
        '/auth/register': { ...customer, email: 'new@example.com', password },
        '/auth/login': { phone: customer.phone, password },
        '/auth/verify-email': { code: '123456' },
        '/profile': { name: customer.name },
        '/profile/email': {
          email: 'new@example.com',
          currentPassword: password,
        },
        '/profile/phone': { phone: customer.phone, currentPassword: password },
        '/profile/password': {
          currentPassword: password,
          newPassword: password,
        },
        '/recent-searches': {
          from: 'CGP',
          to: 'DAC',
          date: TOMORROW,
          class: 'SHOVAN',
        },
        '/bookings': { ...journey, class: 'SHOVAN', seats: [seat] },
        '/bookings/standing': journey,
        '/bookings/:id/cancel': { code: '123456', refundPaisa: 0 },
        '/bookings/:id/feedback': { stars: 5, review: 'Good' },
        '/bookings/:id/upgrade': seat,
        '/admin/users/:userId/role': { role: 'USER' },
        '/admin/trips/:tripId/cancel': { reason: 'Flood' },
        '/organizer/trips/:tripId/cancel': { reason: 'Flood' },
        '/organizer/extra-coaches': {
          trainNumber: 703,
          class: 'SHOVAN',
          coachCount: 1,
          ...period,
        },
        '/organizer/holiday-trains': {
          copyFrom: 703,
          nameEn: 'Eid Special',
          nameBn: 'ঈদ স্পেশাল',
          startTime: '08:00',
          stations: ['CGP', 'DAC'],
          coaches: { SHOVAN: 1 },
          ...period,
        },
        '/counter/sales': {
          ...journey,
          ...customer,
          class: 'SHOVAN',
          seats: [seat],
        },
        '/counter/tickets/cancel': {
          pnr: ids.pnr,
          nid: customer.nid,
          refundPaisa: 0,
        },
        '/tte/trips/:tripId/tickets/find': { nid: customer.nid },
        '/tte/trips/:tripId/upgrades': { bookingId: ids.id, ...seat },
      };

      for (const [path, body] of Object.entries(bodies)) {
        const route = [...PUBLIC, ...PRIVATE].find(
          ([method, one]) => one === path && method !== 'GET',
        );
        for (const field of Object.keys(body)) {
          for (const [index, bad] of BAD_VALUES.entries()) {
            if (index % 8 === 0) {
              ({ app } = createTestApp({ prisma, now: () => NOON }));
            }
            const { status } = await send(
              [...route.slice(0, 2), { ...body, [field]: bad }],
              as(getRole(route)),
            );
            const attack = [path, field, String(bad).slice(0, 20)];
            expect([...attack, status < 500]).toEqual([...attack, true]);
          }
        }
      }
      // Some of the reasons are allowed, so the trip is cancelled. A cancelled
      // trip must not keep a ticket.
      expect(
        await prisma.booking.count({
          where: { status: 'CONFIRMED', trip: { cancelledAt: { not: null } } },
        }),
      ).toBe(0);

      // The trips and coaches have changed, so make them new.
      await clearBookings(prisma);
      await prepare();
    });

    it.each([
      ['an unknown text format', 'application/json; charset=foo', null, 415],
      ['an unknown packing', 'application/json', 'zzz', 415],
      ['a broken packing', 'application/json', 'gzip', 400],
    ])('%s is the mistake of the visitor', async (_, type, packing, status) => {
      const call = request(app).post('/api/auth/login');
      call.set('Content-Type', type);
      if (packing) {
        call.set('Content-Encoding', packing);
      }
      const answer = await call.send('{}');

      expect(answer.status).toBe(status);
      expect(answer.body.error.code).toBe('BAD_REQUEST');
    });

    it('a broken address gets 400, and a reason with an invisible sign too', async () => {
      const address = await send(['GET'], as('OWNER'), '/api/tickets/%');
      const reason = await send(
        [
          'POST',
          '/admin/trips/:tripId/cancel',
          { reason: 'because \0 of rain' },
        ],
        as('ADMIN'),
      );

      expect(address.status).toBe(400);
      expect(address.body.error.code).toBe('BAD_REQUEST');
      expect(reason.status).toBe(400);
      expect(reason.body.error.details).toEqual({
        reason: 'has a sign that is not allowed',
      });
    });

    it('in the body', async () => {
      for (const route of [...PUBLIC, ...PRIVATE]) {
        // New limits for each address, or 429 would hide the real answer.
        ({ app } = createTestApp({ prisma, now: () => NOON }));
        for (const body of route[0] === 'GET' ? [] : BAD_BODIES) {
          const call = request(app)[route[0].toLowerCase()](toUrl(route[1]));
          const { status } = await call
            .set('Authorization', as(getRole(route)))
            .set('Content-Type', 'application/json')
            .send(JSON.stringify(body));
          expect([route[1], body, status < 500]).toEqual([
            route[1],
            body,
            true,
          ]);
        }
      }
    });
  });

  it('one user can send only 300 requests in a minute, all addresses together (R15.3)', async () => {
    const answers = [];
    for (let count = 0; count < 300; count += 1) {
      answers.push((await send(['GET', '/auth/me'], as('USER'))).status);
    }
    expect(new Set(answers)).toEqual(new Set([200]));

    // No private address is forgotten.
    for (const route of [...LOGGED_IN, ...OWNER]) {
      const { status } = await send(route, as('USER'));
      expect([...route.slice(0, 2), status]).toEqual([
        ...route.slice(0, 2),
        429,
      ]);
    }
    const { body, headers } = await send(['GET', '/bookings'], as('USER'));
    expect(body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(headers['retry-after'])).toBeGreaterThan(0);

    // Other users on the same internet address can go on.
    expect((await send(['GET', '/auth/me'], as('OWNER'))).status).toBe(200);
  });

  it('counts the requests of a user without asking Redis', async () => {
    const windowStore = { hit: jest.fn().mockResolvedValue(0) };
    ({ app } = createTestApp({ prisma, now: () => NOON, windowStore }));

    expect((await send(['GET', '/auth/me'], as('USER'))).status).toBe(200);
    expect(windowStore.hit).not.toHaveBeenCalled();
  });

  it.each(Object.keys(STAFF))(
    'the limit for one user also counts on the pages of %s',
    async (role) => {
      for (let count = 0; count < 300; count += 1) {
        await send(['GET', '/auth/me'], as(role));
      }
      for (const route of STAFF[role]) {
        const { status } = await send(route, as(role));
        expect([route[1], status]).toEqual([route[1], 429]);
      }
    },
  );

  it('a period of 10,000 years does not stop the server', async () => {
    const period = { firstDate: '0001-01-01', lastDate: '9999-12-31' };
    const bodies = {
      '/organizer/extra-coaches': {
        trainNumber: 703,
        class: 'SHOVAN',
        coachCount: 1,
        ...period,
      },
      '/organizer/holiday-trains': {
        copyFrom: 703,
        nameEn: 'Eid Special',
        nameBn: 'ঈদ স্পেশাল',
        startTime: '08:00',
        stations: ['CGP', 'DAC'],
        coaches: { SHOVAN: 1 },
        ...period,
      },
    };

    for (const [path, body] of Object.entries(bodies)) {
      const start = performance.now();
      const answer = await send(['POST', path, body], as('ORGANIZER'));

      expect(answer.body.error.details.lastDate).toMatch(/at most 30 days/);
      // It was 5 seconds, and nobody else got an answer in this time.
      expect(performance.now() - start).toBeLessThan(1_000);
    }
  });

  const getRole = (route) =>
    Object.keys(STAFF).find((role) => STAFF[role].includes(route)) ?? 'OWNER';
});
