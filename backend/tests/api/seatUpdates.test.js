const http = require('node:http');
const { once } = require('node:events');

const request = require('supertest');
const { io: connect } = require('socket.io-client');

const { startHoldTimers } = require('../../src/realtime/holdTimers');
const { startSeatUpdates } = require('../../src/realtime/seatUpdates');
const {
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { createToken } = require('../helpers/testUsers');

jest.setTimeout(60_000);

// A real server and real connections: a fake one would not find a wrong room.
describe('live seat updates (R13, BR-29)', () => {
  let prisma;
  let server;
  let io;
  let services;
  let currentTime;
  let sockets;
  let rahim;
  let karim;
  let trip;
  let otherTrip;

  const address = () => `http://127.0.0.1:${server.address().port}`;

  /** Opens a connection and writes down every message. */
  async function openPage(user, tripId) {
    const socket = connect(address(), {
      auth: { token: createToken(user.id, currentTime) },
      reconnection: false,
    });
    sockets.push(socket);
    const messages = [];
    socket.onAny((name, data) => messages.push([name, data]));
    await once(socket, 'connect');
    if (tripId !== undefined) {
      socket.emit('watch', tripId);
      // The answer to "watch": from now on, this page is in the room.
      await once(socket, 'viewers');
    }

    return { socket, messages };
  }

  const changes = ({ messages }) =>
    messages.filter(([name]) => name === 'seats.changed').length;
  /** Long enough for a message that must not come. */
  const waitForMessages = () =>
    new Promise((resolve) => setTimeout(resolve, 300));

  const post = (user, path, body) =>
    request(server)
      .post(`/api/bookings${path}`)
      .set('Authorization', `Bearer ${createToken(user.id, currentTime)}`)
      .set('Idempotency-Key', 'a-key-for-this-test')
      .send(body);
  const hold = (user, seatNumber) =>
    post(user, '', {
      tripId: trip.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: [{ coachId: trip.coaches[0].id, seatNumber }],
    });

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    trip = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
    otherTrip = await findCoaches(prisma, 741, TOMORROW, 'SHOVAN');
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
    sockets = [];
    let app;
    ({ app, services } = createTestApp({ prisma, now: () => currentTime }));
    server = http.createServer(app);
    io = startSeatUpdates({ httpServer: server, ...services });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  });

  afterEach(async () => {
    sockets.forEach((socket) => socket.close());
    // Also closes the server.
    await io.close();
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('tells everybody on this train, and nobody on another one', async () => {
    const page = await openPage(karim, trip.tripId);
    const otherPage = await openPage(karim, otherTrip.tripId);

    const { status, body } = await hold(rahim, 1);
    expect(status).toBe(201);
    await waitForMessages();
    expect(changes(page)).toBe(1);

    await post(rahim, `/${body.booking.id}/release`);
    await waitForMessages();

    expect(changes(page)).toBe(2);
    expect(changes(otherPage)).toBe(0);
  });

  it('says nothing about a hold that failed', async () => {
    await hold(rahim, 1);
    const page = await openPage(karim, trip.tripId);

    expect((await hold(karim, 1)).status).toBe(409);
    await waitForMessages();

    expect(changes(page)).toBe(0);
  });

  it('never says which seat, or who', async () => {
    const page = await openPage(karim, trip.tripId);

    await hold(rahim, 1);
    await waitForMessages();

    expect(page.messages).toContainEqual(['seats.changed', undefined]);
  });

  it.each([
    ['a hold', 8, []],
    ['the payment time', 10, ['payments']],
  ])('tells it when the time of %s is over', async (_, minutes, actions) => {
    const end = NOON.getTime() + minutes * 60_000;
    // For the timers, only 500 ms are left. So the test does not wait for minutes.
    startHoldTimers({ ...services, now: () => new Date(end - 500) });
    const page = await openPage(karim, trip.tripId);
    const { body } = await hold(rahim, 1);
    for (const action of actions) {
      await post(rahim, `/${body.booking.id}/${action}`, {
        provider: 'TEST',
      });
    }
    currentTime = new Date(end);

    await new Promise((resolve) => setTimeout(resolve, 1_200));

    // Once for the hold, and once for its end.
    expect(changes(page)).toBe(2);
    const { status } = await prisma.booking.findFirst();
    expect(status).toBe('EXPIRED');
  });

  it('counts every person once, also with two tabs', async () => {
    const first = await openPage(rahim, trip.tripId);
    await openPage(rahim, trip.tripId);
    const other = await openPage(karim, trip.tripId);
    await waitForMessages();
    expect(first.messages.at(-1)).toEqual(['viewers', 2]);

    other.socket.close();
    await waitForMessages();

    expect(first.messages.at(-1)).toEqual(['viewers', 1]);
  });

  it('listens to only one train for each connection', async () => {
    const page = await openPage(karim, otherTrip.tripId);

    page.socket.emit('watch', trip.tripId);
    page.socket.emit('watch', 'all');
    await hold(rahim, 1);
    await waitForMessages();

    expect(changes(page)).toBe(0);
  });

  it('allows 10 connections for one user, and a new one after one has closed', async () => {
    const tryToOpen = async (user) => {
      const socket = connect(address(), {
        auth: { token: createToken(user.id, currentTime) },
        reconnection: false,
        forceNew: true,
      });
      sockets.push(socket);
      const result = await Promise.race([
        once(socket, 'connect').then(() => 'CONNECTED'),
        once(socket, 'connect_error').then(([error]) => error.message),
      ]);
      return { socket, result };
    };

    // All at the same moment, because tabs open together after a browser restart.
    const lines = await Promise.all(
      Array.from({ length: 12 }, () => tryToOpen(rahim)),
    );
    const results = lines.map(({ result }) => result);
    expect(results.filter((result) => result === 'CONNECTED')).toHaveLength(10);
    expect(
      results.filter((result) => result === 'TOO_MANY_CONNECTIONS'),
    ).toHaveLength(2);
    expect((await tryToOpen(karim)).result).toBe('CONNECTED');

    lines.find(({ result }) => result === 'CONNECTED').socket.close();
    await waitForMessages();

    expect((await tryToOpen(rahim)).result).toBe('CONNECTED');
  });

  it.each([
    ['no token', undefined],
    ['a wrong token', 'abc'],
    ['something that is not a text', { $ne: null }],
  ])('refuses a connection with %s', async (_, token) => {
    const socket = connect(address(), { auth: { token }, reconnection: false });
    sockets.push(socket);

    // Waits for both, so an open door fails at once and not after a long wait.
    const result = await Promise.race([
      once(socket, 'connect').then(() => 'CONNECTED'),
      once(socket, 'connect_error').then(([error]) => error.message),
    ]);

    expect(result).toBe('NOT_LOGGED_IN');
  });

  describe('online, with a line directly to Render (P9)', () => {
    const WEBSITE = 'https://etrain.example.com';

    beforeEach(async () => {
      await io.close();
      server = http.createServer();
      io = startSeatUpdates({
        httpServer: server,
        ...services,
        allowedOrigin: WEBSITE,
      });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
    });

    it.each([
      ['our website', WEBSITE, 'websocket', 'connect'],
      ['our website', WEBSITE, 'polling', 'connect'],
      ['another one', 'https://evil.example.com', 'websocket', 'connect_error'],
      ['another one', 'https://evil.example.com', 'polling', 'connect_error'],
      ['a program', undefined, 'websocket', 'connect_error'],
    ])('%s (%s) with %s: %s', async (_name, origin, transport, expected) => {
      const socket = connect(address(), {
        auth: { token: createToken(rahim.id, currentTime) },
        reconnection: false,
        transports: [transport],
        extraHeaders: origin && { Origin: origin },
      });
      sockets.push(socket);

      const result = await Promise.race(
        ['connect', 'connect_error'].map(
          (name) =>
            new Promise((resolve) => {
              socket.on(name, () => resolve(name));
            }),
        ),
      );

      expect(result).toBe(expected);
    });
  });
});
