const { createTestClient } = require('../helpers/testDatabase');
const { PEOPLE, insertUser } = require('../helpers/testUsers');

/** Noon in Bangladesh. */
const NOON = new Date('2026-12-14T06:00:00Z');

describe('the time in the database', () => {
  let admin;
  let prisma;

  /** Changes the zone for all new connections to the test database. */
  const setZone = (change) =>
    admin.$executeRawUnsafe(`DO $$ BEGIN
      EXECUTE format('ALTER DATABASE %I ${change}', current_database());
    END $$`);

  beforeAll(async () => {
    admin = createTestClient();
    // WHY: on GitHub, PostgreSQL uses UTC anyway. Only a database with another
    // zone shows if the app sets its own.
    await setZone("SET timezone TO ''Asia/Dhaka''");
    prisma = createTestClient();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await setZone('RESET timezone');
    await prisma.user.deleteMany();
    await prisma.$disconnect();
    await admin.$disconnect();
  });

  it('is the real moment, also when the database uses Bangladesh time', async () => {
    const { id } = await insertUser(prisma, PEOPLE.RAHIM);
    await prisma.user.update({ where: { id }, data: { createdAt: NOON } });

    // Seconds since 1970: this number is the same in every time zone.
    const [{ seconds }] = await prisma.$queryRaw`
      SELECT extract(epoch FROM "createdAt")::float8 AS seconds
      FROM "User" WHERE id = ${id}`;

    expect(seconds * 1000).toBe(NOON.getTime());
    const user = await prisma.user.findUnique({ where: { id } });
    expect(user.createdAt).toEqual(NOON);
  });

  it('is the same for a time inside of a raw query', async () => {
    const [{ isSame }] = await prisma.$queryRaw`
      SELECT ${NOON}::timestamptz = to_timestamp(${NOON.getTime() / 1000}) AS "isSame"`;

    expect(isSame).toBe(true);
  });
});
