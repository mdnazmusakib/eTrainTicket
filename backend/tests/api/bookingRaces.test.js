const request = require('supertest');

const {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createMemoryLockStore } = require('../helpers/lockStores');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const REDIS_IS_DOWN = {
  lock: () => Promise.reject(new Error('simulated: no Redis')),
  unlock: () => Promise.reject(new Error('simulated: no Redis')),
};

/**
 * Many requests at the same moment (R16.4). All of them use real connections to
 * a real database. WHY also without Redis: then only the database protects the
 * seats, and the result must be the same (BR-31).
 */
describe.each([
  ['with Redis', createMemoryLockStore()],
  ['without Redis', REDIS_IS_DOWN],
])('bookings at the same moment, %s', (_, lockStore) => {
  let prisma;
  let app;
  let users;

  const hold = (user, trip, seats, change = {}) =>
    request(app)
      .post('/api/bookings')
      .set('Authorization', bearer(user.id, NOON))
      .send({
        tripId: trip.tripId,
        from: 'CGP',
        to: 'DAC',
        class: 'SHOVAN',
        seats: seats.map(([coach, seatNumber]) => ({
          coachId: trip.coaches[coach].id,
          seatNumber,
        })),
        ...change,
      });

  /** Sends all requests together and returns how often each answer came. */
  async function countAnswers(requests) {
    const counts = {};
    for (const { status, body } of await Promise.all(requests)) {
      const answer = status === 201 ? 'HELD' : body.error.code;
      counts[answer] = (counts[answer] ?? 0) + 1;
    }
    return counts;
  }
  const countTickets = () => prisma.bookingSeat.count();

  beforeAll(async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    prisma = createTestClient();
    await prepareTrips(prisma);
    users = await insertPassengers(prisma, 10);
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    ({ app } = createTestApp({ prisma, now: () => NOON, lockStore }));
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
    jest.restoreAllMocks();
  });

  it('gives one seat to exactly 1 of 10 users (R3.3)', async () => {
    const trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');

    const answers = await countAnswers(
      users.map((user) => hold(user, trip, [[0, 1]])),
    );

    expect(answers).toEqual({ HELD: 1, SEAT_TAKEN: 9 });
    expect(await countTickets()).toBe(1);
  });

  it('never gives a user more than 4 tickets (R4.2)', async () => {
    const trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
    const seats = [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
    ];

    const answers = await countAnswers(
      seats.map((seat) => hold(users[0], trip, [seat])),
    );

    expect(answers).toEqual({ HELD: 4, DAILY_LIMIT: 2 });
    expect(await countTickets()).toBe(4);
  });

  it('lets a user hold seats on only one of two trains', async () => {
    const trips = [
      await findCoaches(prisma, 703, TOMORROW, 'SHOVAN'),
      await findCoaches(prisma, 741, TOMORROW, 'SHOVAN'),
    ];

    const answers = await countAnswers(
      trips.map((trip) => hold(users[0], trip, [[0, 1]])),
    );

    expect(answers).toEqual({ HELD: 1, HOLD_ON_OTHER_TRAIN: 1 });
  });

  it('sells exactly the 3 berths of one station to 6 users (R7.8)', async () => {
    const trip = await findCoaches(prisma, 741, IN_SIX_DAYS, 'AC_B');

    const answers = await countAnswers(
      users
        .slice(0, 6)
        .map((user, index) =>
          hold(user, trip, [[0, index + 1]], { class: 'AC_B', from: 'LKS' }),
        ),
    );

    expect(answers).toEqual({ HELD: 3, QUOTA_FULL: 3 });
    expect(await countTickets()).toBe(3);
  });

  it('never blocks two users who choose the same coaches in another order', async () => {
    const trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
    const orders = [
      [
        [0, 1],
        [1, 1],
      ],
      [
        [1, 1],
        [0, 1],
      ],
    ];

    for (let round = 0; round < 5; round += 1) {
      await clearBookings(prisma);
      const answers = await countAnswers(
        orders.map((seats, index) =>
          hold(users[round * 2 + index], trip, seats),
        ),
      );

      expect(answers).toEqual({ HELD: 1, SEAT_TAKEN: 1 });
      expect(await countTickets()).toBe(2);
    }
  });
});
