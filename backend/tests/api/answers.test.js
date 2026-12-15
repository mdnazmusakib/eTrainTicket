const request = require('supertest');

const { createTestApp } = require('../helpers/testApp');
const { clearBookings, createTestClient } = require('../helpers/testDatabase');
const { createToken, insertUser } = require('../helpers/testUsers');

const NOW = new Date('2026-12-14T06:00:00Z');

// Rules for all answers of the API, whatever they are about.
describe('answers of the API', () => {
  let prisma;
  let app;
  let token;

  beforeAll(async () => {
    prisma = createTestClient();
    // Browser tests leave bookings, and a user with a booking cannot be deleted.
    await clearBookings(prisma);
    await prisma.user.deleteMany();
    const user = await insertUser(prisma, {
      name: 'Rahim Uddin',
      email: 'rahim@example.com',
      phone: '01712345678',
      nid: '1234567890',
    });
    token = createToken(user.id, NOW);
    ({ app } = createTestApp({ prisma, now: () => NOW }));
  });

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it.each([
    ['GET', '/api/nothing'],
    ['POST', '/api/bookings/1/nothing'],
    ['DELETE', '/api/stations'],
  ])('answers %s %s with 404 in JSON', async (method, path) => {
    const send = request(app)[method.toLowerCase()];
    const response = await send(path).set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
    expect(response.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'This address does not exist.',
    });
  });

  it.each(['/api/bookings', '/api/auth/me', '/api/recent-searches'])(
    'tells the browser not to keep %s',
    async (path) => {
      const response = await request(app)
        .get(path)
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
    },
  );

  it('tells the browser not to keep a new access token', async () => {
    const person = {
      name: 'Karim Uddin',
      email: 'karim@example.com',
      phone: '01812345678',
      nid: '2234567890',
      password: 'river-boat-42',
    };
    await request(app).post('/api/auth/register').send(person).expect(201);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ phone: person.phone, password: person.password });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('lets the browser keep public answers', async () => {
    const response = await request(app).get('/api/coach-classes');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBeUndefined();
  });
});
