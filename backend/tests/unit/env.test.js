const {
  readAdminSettings,
  readServerSettings,
} = require('../../src/config/env');

const SERVER = {
  PORT: '4000',
  DATABASE_URL: 'postgresql://user:hidden-value@localhost:5432/example',
  JWT_SECRET: 'x'.repeat(32),
  REDIS_URL: 'rediss://default:hidden-value@example.com:6379',
};
const ETHEREAL = {
  SMTP_HOST: 'smtp.ethereal.email',
  SMTP_PORT: '587',
  SMTP_USER: 'demo@ethereal.email',
  SMTP_PASSWORD: 'hidden-value',
};
/** What the hosting company has. */
const ONLINE = {
  ...SERVER,
  NODE_ENV: 'production',
  WEBSITE_URL: 'https://etrain.example.com',
  ORIGIN_SECRET: 's'.repeat(32),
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
    expect(readServerSettings({ ...SERVER, ...ETHEREAL })).toEqual({
      isProduction: false,
      port: 4000,
      databaseUrl: SERVER.DATABASE_URL,
      jwtSecret: SERVER.JWT_SECRET,
      originSecret: null,
      commit: null,
      redisUrl: SERVER.REDIS_URL,
      smtp: {
        host: 'smtp.ethereal.email',
        port: 587,
        user: 'demo@ethereal.email',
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

  it('starts without a mail server', () => {
    expect(readServerSettings(SERVER).smtp).toBeNull();
    // Like the empty lines of .env.example.
    expect(
      readServerSettings({
        ...SERVER,
        SMTP_HOST: '',
        SMTP_USER: '',
        SMTP_PASSWORD: '',
      }).smtp,
    ).toBeNull();
  });

  describe('online', () => {
    it('starts without a mail server', () => {
      expect(readServerSettings(ONLINE)).toMatchObject({
        isProduction: true,
        originSecret: ONLINE.ORIGIN_SECRET,
        smtp: null,
      });
    });

    it('never uses a mail server, even with its settings', () => {
      expect(readServerSettings({ ...ONLINE, ...ETHEREAL }).smtp).toBeNull();
    });

    it.each([
      ['WEBSITE_URL', undefined],
      ['WEBSITE_URL', 'http://etrain.example.com'],
      ['REDIS_URL', 'redis://example.com:6379'],
      ['ORIGIN_SECRET', undefined],
      ['ORIGIN_SECRET', 's'.repeat(31)],
    ])('stops when %s is %j', (name, value) => {
      expect(() => readServerSettings({ ...ONLINE, [name]: value })).toThrow(
        `not correct: ${name}.`,
      );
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
    ['REDIS_URL', undefined],
    ['REDIS_URL', 'https://example.com'],
    ['SMTP_HOST', ''],
    // It would send real emails.
    ['SMTP_HOST', 'smtp.gmail.com'],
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
      readServerSettings({
        ...SERVER,
        ...ETHEREAL,
        ...SHURJOPAY,
        [name]: value,
      }),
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
