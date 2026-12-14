const { getTestDatabaseUrl } = require('../helpers/testDatabase');

describe('getTestDatabaseUrl', () => {
  it('returns an address whose database name ends in _test', () => {
    const url = 'postgresql://user:fake@localhost:5432/etrain_test';

    expect(getTestDatabaseUrl({ DATABASE_URL_TEST: url })).toBe(url);
  });

  it('refuses the development database', () => {
    const url = 'postgresql://user:fake@localhost:5432/etrain_dev';

    expect(() => getTestDatabaseUrl({ DATABASE_URL_TEST: url })).toThrow(
      'must point to a database whose name ends in _test',
    );
  });

  it('refuses a missing address, and never falls back to DATABASE_URL', () => {
    const env = { DATABASE_URL: 'postgresql://user:fake@localhost/etrain_dev' };

    expect(() => getTestDatabaseUrl(env)).toThrow(
      'DATABASE_URL_TEST is missing',
    );
  });
});
