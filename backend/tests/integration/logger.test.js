const { logger } = require('../../src/lib/logger');
const { createTestClient } = require('../helpers/testDatabase');

const PERSON = {
  name: 'Secretname Uddin',
  email: 'secret.mail@example.com',
  phone: '01712345678',
  nid: '1234567890123',
  passwordHash: '$2b$12$secret'.padEnd(60, 'x'),
};

describe('the logs have no personal data (DB5)', () => {
  let prisma;
  const getLog = () => console.error.mock.calls.flat().join(' ');

  /** Runs something that must fail, and returns what the log shows. */
  async function logErrorOf(work) {
    const error = await work().then(
      () => {
        throw new Error('This should have failed.');
      },
      (caught) => caught,
    );
    logger.error('It failed:', error);
    return getLog();
  }

  beforeAll(() => {
    prisma = createTestClient();
  });

  beforeEach(async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await prisma.user.deleteMany();
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  const expectNoData = (log) => {
    for (const value of Object.values(PERSON)) {
      expect(log).not.toContain(value);
    }
  };

  // Real errors of the real database: an invented one would prove nothing.
  it('when a value already exists', async () => {
    await prisma.user.create({ data: PERSON });

    const log = await logErrorOf(() => prisma.user.create({ data: PERSON }));

    expect(log).toContain('P2002');
    expect(log).toContain('Unique constraint failed');
    expectNoData(log);
  });

  it('when the code asks in a wrong way', async () => {
    const log = await logErrorOf(() =>
      prisma.user.create({ data: { ...PERSON, role: 'WRONG' } }),
    );

    expect(log).toContain('PrismaClientValidationError');
    expect(log).toMatch(/^\s+at /m);
    expectNoData(log);
  });

  it('when a rule of the database refuses a row', async () => {
    const log = await logErrorOf(
      () =>
        prisma.$executeRaw`INSERT INTO "User" ("name", "email", "phone", "nid") VALUES (${PERSON.name}, ${PERSON.email}, ${PERSON.phone}, ${PERSON.nid})`,
    );

    expect(log).toContain('P2010');
    expectNoData(log);
  });

  it.each([
    ['an email', 'no mailbox for rahim.u+1@mail.example.com', 'rahim'],
    ['a phone number', 'sent to 01712345678.', '01712345678'],
    ['a phone number with +88', 'sent to +8801712345678', '1712345678'],
    ['an NID with 10 digits', 'nid=1234567890', '1234567890'],
    ['an NID with 17 digits', 'nid 12345678901234567', '12345678901234567'],
    ['a login token', 'token eyJhbGciOi.eyJzdWIi.abc-_1', 'eyJ'],
    [
      'a password of a database',
      'postgresql://app:hidden-pw@db:5432/x',
      'hidden-pw',
    ],
  ])('hides %s in a text', (_name, text, secret) => {
    logger.error(text, new Error(text));

    expect(getLog()).not.toContain(secret);
  });

  it('keeps what we need to find a problem', () => {
    logger.error(
      'Booking 1234567 could not be ended:',
      new TypeError('x is 5'),
    );

    expect(getLog()).toContain('Booking 1234567 could not be ended:');
    expect(getLog()).toContain('TypeError: x is 5');
    expect(getLog()).toContain('logger.test.js');
  });
});
