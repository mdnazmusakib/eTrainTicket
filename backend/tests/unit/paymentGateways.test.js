const {
  createPaymentGateways,
} = require('../../src/adapters/payment/createPaymentGateways');

const websiteUrl = 'http://localhost:5173';
const sslcommerz = {
  baseUrl: 'https://sandbox.sslcommerz.com',
  storeId: 'demo-store',
  storePassword: 'demo',
};
const shurjopay = {
  baseUrl: 'https://sandbox.shurjopayment.com',
  username: 'demo-merchant',
  password: 'demo',
  prefix: 'DEM',
};

describe('createPaymentGateways (R10.1)', () => {
  const list = (settings, isProduction = false) =>
    Object.keys(
      createPaymentGateways({
        settings: {
          websiteUrl,
          sslcommerz: null,
          shurjopay: null,
          ...settings,
        },
        now: () => new Date(),
        isProduction,
      }),
    );

  it('offers the companies with settings, and the test page last', () => {
    expect(list({ sslcommerz, shurjopay })).toEqual([
      'SSLCOMMERZ',
      'SHURJOPAY',
      'TEST',
    ]);
    expect(list({ shurjopay })).toEqual(['SHURJOPAY', 'TEST']);
    expect(list({})).toEqual(['TEST']);
  });

  it('never offers the test page online, also without NODE_ENV', () => {
    const online = { websiteUrl: 'https://etrain.example.com' };

    expect(list({ ...online, shurjopay })).toEqual(['SHURJOPAY']);
    expect(() => list(online)).toThrow('There is no payment company');
  });

  it('never offers the test page in production', () => {
    expect(list({ sslcommerz }, true)).toEqual(['SSLCOMMERZ']);
    expect(() => list({}, true)).toThrow('There is no payment company');
  });
});
