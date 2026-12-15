const {
  readAdminSettings,
  readServerSettings,
} = require('../../src/config/env');

const SERVER = {
  PORT: '4000',
  DATABASE_URL: 'postgresql://user:hidden-value@localhost:5432/example',
  JWT_SECRET: 'x'.repeat(32),
  REDIS_URL: 'rediss://default:hidden-value@example.com:6379',
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '587',
  SMTP_USER: 'demo@example.com',
  SMTP_PASSWORD: 'hidden-value',
};
const SSLCOMMERZ = {
  SSLCOMMERZ_STORE_ID: 'demo-store',
  SSLCOMMERZ_STORE_PASSWORD: 'hidden-value',
};
const SHURJOPAY = {
  SHURJOPAY_USERNAME: 'demo-merchant',
  SHURJOPAY_PASSWORD: 'hidden-value',
  SHURJOPAY_PREFIX: 'DEM',
};
const ADMIN = {
  ADMIN_NAME: 'Test Admin',
  ADMIN_EMAIL: 'Admin@Example.com',
  ADMIN_PHONE: '01900000000',
  ADMIN_NID: '1000000000',
  ADMIN_PASSWORD: 'only-for-tests-1',
};

describe('readServerSettings', () => {
  it('returns the settings, with the ports as numbers', () => {
    expect(readServerSettings(SERVER)).toEqual({
      port: 4000,
      databaseUrl: SERVER.DATABASE_URL,
      jwtSecret: SERVER.JWT_SECRET,
      redisUrl: SERVER.REDIS_URL,
      smtp: {
        host: 'smtp.example.com',
        port: 587,
        user: 'demo@example.com',
        password: 'hidden-value',
      },
      payment: {
        websiteUrl: 'http://localhost:5173',
        sslcommerz: null,
        shurjopay: null,
      },
    });
  });

  it('reads the payment companies', () => {
    const { payment } = readServerSettings({
      ...SERVER,
      ...SSLCOMMERZ,
      ...SHURJOPAY,
      WEBSITE_URL: 'https://etrain.example.com/',
    });

    expect(payment).toEqual({
      // Without the last "/", because we add a path.
      websiteUrl: 'https://etrain.example.com',
      sslcommerz: {
        baseUrl: 'https://sandbox.sslcommerz.com',
        storeId: 'demo-store',
        storePassword: 'hidden-value',
      },
      shurjopay: {
        baseUrl: 'https://sandbox.shurjopayment.com',
        username: 'demo-merchant',
        password: 'hidden-value',
        prefix: 'DEM',
      },
    });
  });

  it.each([...Object.keys(SSLCOMMERZ), ...Object.keys(SHURJOPAY)])(
    'stops when only %s is forgotten',
    (name) => {
      expect(() =>
        readServerSettings({
          ...SERVER,
          ...SSLCOMMERZ,
          ...SHURJOPAY,
          [name]: '',
        }),
      ).toThrow(`not correct: ${name}.`);
    },
  );

  it('uses port 3000 when PORT is missing', () => {
    expect(readServerSettings({ ...SERVER, PORT: undefined }).port).toBe(3000);
  });

  it.each([
    ['JWT_SECRET', undefined],
    ['JWT_SECRET', ''],
    ['JWT_SECRET', 'x'.repeat(31)],
    ['DATABASE_URL', undefined],
    ['PORT', 'abc'],
    ['REDIS_URL', undefined],
    ['REDIS_URL', 'https://example.com'],
    ['SMTP_HOST', ''],
    ['SMTP_PORT', 'abc'],
    ['SMTP_USER', undefined],
    ['SMTP_PASSWORD', undefined],
    ['WEBSITE_URL', 'localhost'],
    // The live address: real money.
    ['SSLCOMMERZ_URL', 'https://securepay.sslcommerz.com'],
    ['SSLCOMMERZ_URL', 'http://sandbox.sslcommerz.com'],
    ['SHURJOPAY_URL', 'https://engine.shurjopayment.com'],
    ['SHURJOPAY_PREFIX', 'TOOLONG'],
  ])('stops when %s is %j', (name, value) => {
    expect(() =>
      readServerSettings({ ...SERVER, ...SHURJOPAY, [name]: value }),
    ).toThrow(`not correct: ${name}.`);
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
