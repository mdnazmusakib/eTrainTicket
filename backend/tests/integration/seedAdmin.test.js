const { seedAdmin } = require('../../src/services/seedAdmin.service');
const { createTestClient } = require('../helpers/testDatabase');

const ADMIN = {
  name: 'Test Admin',
  email: 'admin@example.com',
  phone: '01900000000',
  nid: '1000000000',
  password: 'only-for-tests-1',
};

describe('seedAdmin (R1.5)', () => {
  let prisma;

  beforeAll(() => {
    prisma = createTestClient();
  });

  beforeEach(() => prisma.user.deleteMany());

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('creates one verified admin with a hashed password', async () => {
    expect(await seedAdmin(prisma, ADMIN)).toBe(true);

    const users = await prisma.user.findMany();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ role: 'ADMIN', isVerified: true });
    expect(users[0].passwordHash).toMatch(/^\$2b\$12\$/);
  });

  it('changes nothing the second time, even with other values', async () => {
    await seedAdmin(prisma, ADMIN);
    const before = await prisma.user.findMany();

    const isNew = await seedAdmin(prisma, {
      ...ADMIN,
      phone: '01911111111',
      password: 'another-password',
    });

    expect(isNew).toBe(false);
    expect(await prisma.user.findMany()).toEqual(before);
  });
});
