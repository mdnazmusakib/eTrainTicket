const {
  readAdminSettings,
  readServerSettings,
} = require('../../src/config/env');

const SERVER = {
  PORT: '4000',
  DATABASE_URL: 'postgresql://user:hidden-value@localhost:5432/example',
  JWT_SECRET: 'x'.repeat(32),
};
const ADMIN = {
  ADMIN_NAME: 'Test Admin',
  ADMIN_EMAIL: 'Admin@Example.com',
  ADMIN_PHONE: '01900000000',
  ADMIN_NID: '1000000000',
  ADMIN_PASSWORD: 'only-for-tests-1',
};

describe('readServerSettings', () => {
  it('returns the settings, with the port as a number', () => {
    expect(readServerSettings(SERVER)).toEqual({
      port: 4000,
      databaseUrl: SERVER.DATABASE_URL,
      jwtSecret: SERVER.JWT_SECRET,
    });
  });

  it('uses port 3000 when PORT is missing', () => {
    expect(readServerSettings({ ...SERVER, PORT: undefined }).port).toBe(3000);
  });

  it.each([
    ['JWT_SECRET', undefined],
    ['JWT_SECRET', ''],
    ['JWT_SECRET', 'x'.repeat(31)],
    ['DATABASE_URL', undefined],
    ['PORT', 'abc'],
  ])('stops when %s is %j', (name, value) => {
    expect(() => readServerSettings({ ...SERVER, [name]: value })).toThrow(
      `not correct: ${name}.`,
    );
  });

  it('never shows a value in the message', () => {
    expect.assertions(1);
    try {
      readServerSettings({ ...SERVER, JWT_SECRET: 'short-secret' });
    } catch (error) {
      expect(error.message).not.toMatch(/short-secret|hidden-value/);
    }
  });
});

describe('readAdminSettings (R1.5)', () => {
  it('returns the admin account', () => {
    expect(readAdminSettings(ADMIN)).toEqual({
      name: 'Test Admin',
      email: 'admin@example.com',
      phone: '01900000000',
      nid: '1000000000',
      password: 'only-for-tests-1',
    });
  });

  it('names all missing settings together', () => {
    expect(() => readAdminSettings({})).toThrow(
      'ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_NID, ADMIN_PASSWORD',
    );
  });
});
