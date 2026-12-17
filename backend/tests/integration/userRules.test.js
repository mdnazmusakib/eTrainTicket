const { createTestClient } = require('../helpers/testDatabase');
const { PEOPLE, insertUser } = require('../helpers/testUsers');

// These rules are the last guard. They must work even when a bug in our code
// skips the checks in validators/fields.js. So this test writes directly.
describe('rules of the User table', () => {
  let prisma;

  beforeAll(() => {
    prisma = createTestClient();
  });

  beforeEach(() => prisma.user.deleteMany());

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it.each([
    ['phone', 'abc'],
    ['phone', '+8801712345678'],
    ['phone', '01712345678\n'],
    ['nid', '123'],
    ['nid', '12345678901'],
    ['email', 'RAHIM@example.com'],
    ['email', 'rahim'],
    ['name', ''],
    ['name', '   '],
    ['name', 'a'.repeat(101)],
    ['passwordHash', 'river-boat-42'],
    ['passwordHash', ''],
  ])('refuses the %s %j', async (field, value) => {
    const write = insertUser(prisma, { ...PEOPLE.RAHIM, [field]: value });

    // The name of the rule shows that this rule refused it, and no other one.
    await expect(write).rejects.toThrow(`User_${field}_check`);
    expect(await prisma.user.count()).toBe(0);
  });

  it('refuses a wrong value in an update too', async () => {
    const { id } = await insertUser(prisma, PEOPLE.RAHIM);

    await expect(
      prisma.user.update({ where: { id }, data: { phone: 'abc' } }),
    ).rejects.toThrow('User_phone_check');
  });

  it.each([
    ['nid', '12345678901234567'],
    ['name', 'রহিম উদ্দিন'],
    ['name', 'র'.repeat(100)],
  ])('accepts the %s %s', async (field, value) => {
    const user = await insertUser(prisma, { ...PEOPLE.RAHIM, [field]: value });

    expect(user[field]).toBe(value);
  });

  it('allows only one admin, but many users with another role', async () => {
    const rahim = await insertUser(prisma, { ...PEOPLE.RAHIM, role: 'ADMIN' });
    const karim = await insertUser(prisma, { ...PEOPLE.KARIM, role: 'TTE' });

    await expect(
      prisma.user.update({ where: { id: karim.id }, data: { role: 'ADMIN' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await prisma.user.update({
      where: { id: rahim.id },
      data: { role: 'TTE' },
    });
    expect(await prisma.user.count({ where: { role: 'TTE' } })).toBe(2);
  });
});
