const request = require('supertest');

const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { createTestApp } = require('../helpers/testApp');
const {
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { FIVE_TRAINS } = require('../helpers/testTrains');
const { PEOPLE, bearer, insertUser } = require('../helpers/testUsers');

const stations = require('../../../data/stations.json');

const SEARCH = { from: 'CGP', to: 'DAC', date: '2026-12-20', class: 'SHOVAN' };

describe('/api/recent-searches (R18.3, BR-35)', () => {
  let prisma;
  let app;
  let currentTime;
  let rahim;

  const get = (user = rahim) =>
    request(app)
      .get('/api/recent-searches')
      .set('Authorization', bearer(user.id, currentTime));
  const save = (search, user = rahim) => {
    currentTime = new Date(currentTime.getTime() + 1_000);

    return request(app)
      .post('/api/recent-searches')
      .set('Authorization', bearer(user.id, currentTime))
      .send(search);
  };

  beforeAll(async () => {
    prisma = createTestClient();
    await clearReferenceData(prisma);
    await seedReferenceData(prisma, { stations, trains: FIVE_TRAINS });
  });

  beforeEach(async () => {
    currentTime = new Date('2026-12-14T06:00:00Z');
    ({ app } = createTestApp({ prisma, now: () => currentTime }));
    await prisma.user.deleteMany();
    rahim = await insertUser(prisma, PEOPLE.RAHIM);
  });

  afterAll(async () => {
    await prisma.user.deleteMany();
    await clearReferenceData(prisma);
    await prisma.$disconnect();
  });

  it('needs a login', async () => {
    const path = '/api/recent-searches';

    expect((await request(app).get(path)).status).toBe(401);
    expect((await request(app).post(path).send(SEARCH)).status).toBe(401);
  });

  it('keeps the last 5 searches, newest first', async () => {
    for (const to of ['FNN', 'LKS', 'CML', 'AKH', 'BRA', 'DAC']) {
      expect((await save({ ...SEARCH, to })).status).toBe(204);
    }

    const { status, body } = await get();

    expect(status).toBe(200);
    expect(body.searches.map(({ to }) => to)).toEqual([
      'DAC',
      'BRA',
      'AKH',
      'CML',
      'LKS',
    ]);
    expect(body.searches[0]).toEqual(SEARCH);
    expect(await prisma.recentSearch.count()).toBe(5);
  });

  it('saves a route only once, with the newest date and class', async () => {
    await save(SEARCH);
    await save({ ...SEARCH, to: 'FNN' });
    await save({ ...SEARCH, date: '2026-12-21', class: 'SNIGDHA' });

    const { body } = await get();

    expect(body.searches).toEqual([
      { ...SEARCH, date: '2026-12-21', class: 'SNIGDHA' },
      { ...SEARCH, to: 'FNN' },
    ]);
  });

  it('never shows or deletes the searches of someone else', async () => {
    const karim = await insertUser(prisma, PEOPLE.KARIM);
    await save({ ...SEARCH, to: 'FNN' }, karim);
    for (const to of ['LKS', 'CML', 'AKH', 'BRA', 'DAC']) {
      await save({ ...SEARCH, to });
    }

    expect((await get(karim)).body.searches).toEqual([
      { ...SEARCH, to: 'FNN' },
    ]);
    expect((await get()).body.searches).toHaveLength(5);
  });

  it.each([
    ['an unknown station', { from: 'XYZ' }, 'from'],
    ['two equal stations', { to: 'CGP' }, 'to'],
    ['an unknown class', { class: 'VIP' }, 'class'],
    ['a wrong date', { date: 'tomorrow' }, 'date'],
    ['the id of another user', { userId: 1 }, 'userId'],
  ])('refuses %s', async (_, change, field) => {
    const { status, body } = await save({ ...SEARCH, ...change });

    expect(status).toBe(400);
    expect(body.error.details).toEqual({ [field]: expect.any(String) });
    expect(await prisma.recentSearch.count()).toBe(0);
  });
});
