const request = require('supertest');

const { hashPassword } = require('../../src/lib/password');
const { createPnr } = require('../../src/lib/pnr');
const { lockBooking } = require('../../src/repositories/booking.repository');
const {
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createMemoryCacheStore } = require('../helpers/cacheStores');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer, insertUser } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('feedback after the journey (R11.2 to R11.6)', () => {
  let prisma;
  let app;
  let services;
  let mails;
  let currentTime;
  let passengers;
  let rahim;
  let karim;
  let admin;
  let trips;

  const call = (method, path, user) => {
    const sent = request(app)[method](`/api${path}`);
    return user
      ? sent.set('Authorization', bearer(user.id, currentTime))
      : sent;
  };
  const sendDue = () => services.emailOutboxService.sendDue();

  /** Holds one seat from Chattogram and pays it. */
  async function buy(user, { seat = 1, to = 'DAC', trip = trips.day } = {}) {
    const tranPart = `${user.id}-${trip.tripId}-${seat}`.padEnd(16, '0');
    const held = await call('post', '/bookings', user).send({
      tripId: trip.tripId,
      from: 'CGP',
      to,
      class: 'SHOVAN',
      seats: [{ coachId: trip.coaches[0].id, seatNumber: seat }],
    });
    expect({ status: held.status, error: held.body.error }).toEqual({
      status: 201,
    });
    const { id } = held.body.booking;
    const { body } = await call('post', `/bookings/${id}/payments`, user)
      .set('Idempotency-Key', tranPart)
      .send({ provider: 'TEST' });
    await request(app)
      .post(`/api/test-gateway/payments/${body.paymentUrl.split('/').at(-1)}`)
      .send({ action: 'PAY' });

    return read(user, id);
  }
  const read = async (user, id) =>
    (await call('get', `/bookings/${id}`, user)).body.booking;
  const arriveWith = ({ arrivalAt }, msLater = 0) => {
    currentTime = new Date(Date.parse(arrivalAt) + msLater);
  };
  const rate = (user, { id }, input = { stars: 4 }) =>
    call('post', `/bookings/${id}/feedback`, user).send(input);
  const getRating = async (number = 703) =>
    (await call('get', `/trains/${number}`)).body.train.rating;
  const listAll = async (query = '', user = admin) =>
    call('get', `/admin/feedback${query}`, user);
  const codeOf = ({ status, body }) => [status, body.error?.code];

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    passengers = await insertPassengers(prisma, 8);
    [rahim, karim] = passengers;
    admin = await insertUser(prisma, {
      name: 'Test Admin',
      email: 'admin@example.com',
      phone: '01900000000',
      nid: '1000000000',
      role: 'ADMIN',
    });
    trips = {
      day: await findCoaches(prisma, 703, TOMORROW, 'SHOVAN'),
      night: await findCoaches(prisma, 741, TOMORROW, 'SHOVAN'),
    };
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
    ({ app, services, mails } = createTestApp({
      prisma,
      now: () => currentTime,
      // A real cache: the rating must be new in spite of it (R11.6).
      cacheStore: createMemoryCacheStore(),
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('the email (R11.2)', () => {
    const feedbackMails = () =>
      mails.filter(({ subject }) => subject.startsWith('How was'));
    const getRow = (bookingId) =>
      prisma.emailOutbox.findUnique({
        where: {
          bookingId_type_stopIndex: {
            bookingId,
            type: 'FEEDBACK_REQUEST',
            stopIndex: 0,
          },
        },
      });

    it('comes exactly 1 hour after the arrival, once', async () => {
      const booking = await buy(rahim);

      arriveWith(booking, HOUR - 1);
      await sendDue();
      expect(feedbackMails()).toEqual([]);

      arriveWith(booking, HOUR);
      await Promise.all([sendDue(), sendDue(), sendDue()]);
      arriveWith(booking, 5 * DAY);
      await sendDue();

      expect(feedbackMails()).toHaveLength(1);
      const [{ to, subject, text }] = feedbackMails();
      expect(to).toBe(rahim.email);
      expect(subject).toBe(
        `How was your journey? ${booking.trip.train.nameEn} (703)`,
      );
      expect(text).toContain('from Chattogram to Dhaka');
      expect(text).toContain(
        `http://localhost:5173/bookings/${booking.id}/feedback`,
      );
      for (const secret of [rahim.nid, rahim.phone, booking.pnr]) {
        expect(text).not.toContain(secret);
      }
    });

    it('counts from the station of the passenger, not from the last one', async () => {
      const toLast = await buy(rahim);
      const { stops } = (await call('get', '/trains/703')).body.train;
      const toMiddle = await buy(karim, { seat: 2, to: stops[2].code });
      expect(Date.parse(toMiddle.arrivalAt)).toBeLessThan(
        Date.parse(toLast.arrivalAt) - HOUR,
      );

      arriveWith(toMiddle, HOUR);
      await sendDue();

      expect(feedbackMails().map(({ to }) => to)).toEqual([karim.email]);
    });

    it('does not come for a ticket that was cancelled', async () => {
      const booking = await buy(rahim);
      await prisma.$transaction(async (tx) => {
        await services.bookingLifecycle.transition(
          tx,
          await lockBooking(tx, booking.id),
          'CANCELLED',
        );
      });

      arriveWith(booking, HOUR);
      await sendDue();

      expect(feedbackMails()).toEqual([]);
      expect((await getRow(booking.id)).status).toBe('CANCELLED');
    });

    it('does not come when the passenger has already rated', async () => {
      const booking = await buy(rahim);
      arriveWith(booking, MINUTE);
      await rate(rahim, booking).expect(201);

      arriveWith(booking, HOUR);
      await sendDue();

      expect(feedbackMails()).toEqual([]);
    });

    it('goes to the new address after the user has changed it', async () => {
      const user = passengers[7];
      const oldEmail = user.email;
      const currentPassword = 'river-boat-42';
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(currentPassword) },
      });
      // Another user, whose address must stay.
      await buy(rahim, { seat: 2 });
      const booking = await buy(user);
      await sendDue();

      const email = 'new-address@example.com';
      await call('post', '/profile/email', user)
        .send({ email, currentPassword })
        .expect(204);
      const [code] = mails.at(-1).text.match(/\d{6}/);
      await call('post', '/profile/email/confirm', user)
        .send({ code })
        .expect(200);
      arriveWith(booking, HOUR);
      await sendDue();

      expect(
        feedbackMails()
          .map(({ to }) => to)
          .sort(),
      ).toEqual([email, rahim.email]);
      // The email that was sent before keeps its address.
      const sent = await prisma.emailOutbox.findUnique({
        where: {
          bookingId_type_stopIndex: {
            stopIndex: 0,
            bookingId: booking.id,
            type: 'PURCHASE_CONFIRMATION',
          },
        },
      });
      expect(sent.toEmail).toBe(oldEmail);
    });
  });

  describe('sending it (R11.3)', () => {
    it('saves everything, and shows the passenger only the stars', async () => {
      const booking = await buy(rahim);
      expect(booking.feedback).toEqual({ phase: 'TOO_EARLY', stars: null });
      arriveWith(booking);
      expect((await read(rahim, booking.id)).feedback.phase).toBe('OPEN');

      const { status, body } = await rate(rahim, booking, {
        stars: 2,
        review: 'Friendly staff',
        complaint: 'The fan was broken',
      });

      expect(status).toBe(201);
      expect(body.booking.feedback).toEqual({ phase: 'DONE', stars: 2 });
      expect(JSON.stringify(body)).not.toContain('fan');
      expect(await prisma.feedback.findMany()).toMatchObject([
        {
          bookingId: booking.id,
          stars: 2,
          review: 'Friendly staff',
          complaint: 'The fan was broken',
          createdAt: currentTime,
        },
      ]);
    });

    it('works only after the arrival, and for 30 days', async () => {
      const booking = await buy(rahim);

      arriveWith(booking, -1);
      expect(codeOf(await rate(rahim, booking))).toEqual([
        409,
        'FEEDBACK_TOO_EARLY',
      ]);
      arriveWith(booking, 30 * DAY);
      expect(codeOf(await rate(rahim, booking))).toEqual([
        409,
        'FEEDBACK_CLOSED',
      ]);
      arriveWith(booking, 30 * DAY - 1);
      expect((await rate(rahim, booking)).status).toBe(201);
    });

    it('is final: a second one changes nothing', async () => {
      const booking = await buy(rahim);
      arriveWith(booking);
      await rate(rahim, booking, { stars: 5 });

      expect(codeOf(await rate(rahim, booking, { stars: 1 }))).toEqual([
        409,
        'FEEDBACK_DONE',
      ]);
      expect(await getRating()).toEqual({ average: 5, count: 1 });
    });

    it('counts once, also with 5 clicks at the same moment', async () => {
      const booking = await buy(rahim);
      arriveWith(booking);

      const answers = await Promise.all(
        [1, 2, 3, 4, 5].map((stars) => rate(rahim, booking, { stars })),
      );

      expect(answers.map(({ status }) => status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
      expect((await getRating()).count).toBe(1);
    });

    it('is not possible without a paid ticket', async () => {
      const { body } = await call('post', '/bookings', rahim).send({
        tripId: trips.day.tripId,
        from: 'CGP',
        to: 'DAC',
        class: 'SHOVAN',
        seats: [{ coachId: trips.day.coaches[0].id, seatNumber: 1 }],
      });
      arriveWith(body.booking);

      expect(codeOf(await rate(rahim, body.booking))).toEqual([
        409,
        'FEEDBACK_NONE',
      ]);
    });

    it('is only for the own booking, and only with a login', async () => {
      const booking = await buy(rahim);
      arriveWith(booking);

      expect((await rate(karim, booking)).status).toBe(404);
      expect((await rate(admin, booking)).status).toBe(404);
      expect((await rate(null, booking)).status).toBe(401);
      expect(await prisma.feedback.count()).toBe(0);
    });

    it.each([
      [{ stars: 6 }, 'stars'],
      [{}, 'stars'],
      [{ stars: 5, review: 'x'.repeat(1_001) }, 'review'],
      [{ stars: 5, bookingId: 1 }, 'bookingId'],
    ])('refuses wrong input (%#)', async (input, field) => {
      const { status, body } = await rate(rahim, { id: 1 }, input);

      expect(status).toBe(400);
      expect(Object.keys(body.error.details)).toEqual([field]);
    });

    it('saves nothing when the rating of the train cannot be saved', async () => {
      const booking = await buy(rahim);
      arriveWith(booking);
      jest.spyOn(console, 'error').mockImplementation(() => {});
      // With this broken row, the database refuses the next rating.
      await prisma.$executeRaw`ALTER TABLE "TrainRating" ADD CONSTRAINT "test_full" CHECK ("ratingCount" < 1)`;
      try {
        expect((await rate(rahim, booking)).status).toBe(500);
      } finally {
        await prisma.$executeRaw`ALTER TABLE "TrainRating" DROP CONSTRAINT "test_full"`;
      }

      expect(await prisma.feedback.count()).toBe(0);
      expect((await rate(rahim, booking)).status).toBe(201);
    });
  });

  describe('the rating of a train (R11.5, R11.6)', () => {
    const search = async () =>
      (await call('get', `/trips?from=CGP&to=DAC&date=${TOMORROW}`, karim)).body
        .trips;

    it('is null before the first one, and new at the next request', async () => {
      const first = await buy(rahim, { seat: 1 });
      const second = await buy(karim, { seat: 2 });
      expect(await getRating()).toBeNull();

      arriveWith(first);
      await rate(rahim, first, { stars: 5 });
      expect(await getRating()).toEqual({ average: 5, count: 1 });
      await rate(karim, second, { stars: 4 });

      expect(await getRating()).toEqual({ average: 4.5, count: 2 });
      expect(await getRating(741)).toBeNull();
    });

    it('is also on the search results, for each train its own', async () => {
      const day = await buy(rahim, { seat: 1 });
      const night = await buy(karim, { seat: 2, trip: trips.night });
      arriveWith(night);
      await rate(rahim, day, { stars: 3 });
      // The search works only for trains that have not left.
      currentTime = NOON;
      const ratingsOf = (found) =>
        Object.fromEntries(
          found.map(({ train }) => [train.number, train.rating]),
        );
      expect(ratingsOf(await search())).toMatchObject({
        703: { average: 3, count: 1 },
        741: null,
      });

      arriveWith(night);
      await rate(karim, night, { stars: 1 });
      currentTime = NOON;

      // The trains are still in the cache, but the stars are new.
      expect(ratingsOf(await search())).toMatchObject({
        703: { average: 3, count: 1 },
        741: { average: 1, count: 1 },
      });
    });

    it('does not count a complaint without stars', async () => {
      const booking = await buy(rahim);
      arriveWith(booking);

      await rate(rahim, booking, { complaint: 'Too late' }).expect(201);

      expect(await getRating()).toBeNull();
      expect((await read(rahim, booking.id)).feedback).toEqual({
        phase: 'DONE',
        stars: null,
      });
    });

    it('loses no star when 8 passengers rate at the same moment', async () => {
      const bookings = [];
      for (const [index, user] of passengers.entries()) {
        bookings.push(await buy(user, { seat: index + 1 }));
      }
      arriveWith(bookings[0]);
      const stars = [5, 4, 4, 3, 5, 1, 2, 5];

      await Promise.all(
        passengers.map((user, index) =>
          rate(user, bookings[index], { stars: stars[index] }).expect(201),
        ),
      );

      // 29 / 8 = 3.625
      expect(await getRating()).toEqual({ average: 3.6, count: 8 });
      expect(await prisma.trainRating.findMany()).toMatchObject([
        { starsSum: 29, ratingCount: 8 },
      ]);
    });
  });

  describe('the list of the admin (R11.3)', () => {
    it('shows who said what about which journey', async () => {
      const booking = await buy(rahim);
      arriveWith(booking);
      await rate(rahim, booking, { stars: 1, complaint: 'The fan was broken' });

      const { status, body } = await listAll();

      expect(status).toBe(200);
      expect(body).toEqual({
        feedback: [
          {
            id: expect.any(Number),
            stars: 1,
            review: null,
            complaint: 'The fan was broken',
            createdAt: currentTime.toISOString(),
            train: booking.trip.train,
            from: 'Chattogram',
            to: 'Dhaka',
            departureAt: booking.departureAt,
            pnr: booking.pnr,
            passengerName: rahim.name,
          },
        ],
        hasMore: false,
      });
    });

    it.each(['USER', 'ORGANIZER', 'COUNTER_STAFF', 'TTE'])(
      'answers 403 for the role %s',
      async (role) => {
        await prisma.user.update({ where: { id: karim.id }, data: { role } });

        const { status, body } = await listAll('', karim);

        expect(status).toBe(403);
        expect(body.feedback).toBeUndefined();
      },
    );

    it('answers 401 without a login', async () => {
      expect((await listAll('', null)).status).toBe(401);
    });

    it('can show only complaints, and only one train', async () => {
      const day = await buy(rahim, { seat: 1 });
      const other = await buy(karim, { seat: 2 });
      const night = await buy(passengers[2], { seat: 3, trip: trips.night });
      arriveWith(night);
      await rate(rahim, day, { complaint: 'day' });
      await rate(karim, other, { stars: 5 });
      await rate(passengers[2], night, { complaint: 'night' });
      const find = async (query) =>
        (await listAll(query)).body.feedback.map(
          ({ stars, complaint }) => complaint ?? stars,
        );

      expect(await find('')).toEqual(['night', 5, 'day']);
      expect(await find('?complaints=true')).toEqual(['night', 'day']);
      expect(await find('?train=703')).toEqual([5, 'day']);
      expect(await find('?train=703&complaints=true')).toEqual(['day']);
    });

    it.each(['?complaints=yes', '?train=abc', '?after=0', '?page=2'])(
      'refuses %s',
      async (query) => {
        expect((await listAll(query)).status).toBe(400);
      },
    );

    it('shows 20 at a time, and every one exactly once', async () => {
      const booking = await buy(rahim);
      // Copies, because the rules would not allow so many bookings.
      const copy = await prisma.booking.findUnique({
        where: { id: booking.id },
        omit: { id: true },
      });
      for (let index = 0; index < 40; index += 1) {
        const { id } = await prisma.booking.create({
          data: { ...copy, pnr: createPnr() },
        });
        await prisma.feedback.create({
          data: { bookingId: id, stars: 3, createdAt: NOON },
        });
      }

      const first = (await listAll()).body;
      const second = (await listAll(`?after=${first.feedback.at(-1).id}`)).body;

      expect([first.feedback.length, first.hasMore]).toEqual([20, true]);
      expect([second.feedback.length, second.hasMore]).toEqual([20, false]);
      const ids = [...first.feedback, ...second.feedback].map(({ id }) => id);
      expect(ids).toEqual([...new Set(ids)].sort((a, b) => b - a));
      expect(ids).toHaveLength(40);
    });
  });

  describe('the database itself refuses', () => {
    it.each([
      ['0 stars', { stars: 0 }, 'Feedback_stars_check'],
      ['6 stars', { stars: 6 }, 'Feedback_stars_check'],
      ['nothing', {}, 'Feedback_not_empty_check'],
      ['an empty text', { review: '' }, 'Feedback_text_check'],
      [
        'a text that is too long',
        { complaint: 'x'.repeat(1_001) },
        'Feedback_text_check',
      ],
    ])('%s', async (_, data, constraint) => {
      const { id } = await buy(rahim);

      await expect(
        prisma.feedback.create({
          data: { ...data, bookingId: id, createdAt: NOON },
        }),
      ).rejects.toThrow(constraint);
    });

    it('a sum that cannot come from 1 to 5 stars', async () => {
      const { id: trainId } = await prisma.train.findUnique({
        where: { number: 703 },
      });

      await expect(
        prisma.trainRating.create({
          data: { trainId, starsSum: 11, ratingCount: 2 },
        }),
      ).rejects.toThrow('TrainRating_sum_check');
    });
  });
});
