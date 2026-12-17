const http = require('node:http');

const { createCompanyApi } = require('../../src/adapters/payment/companyApi');
const { NoAnswerError } = require('../../src/lib/errors');

describe('asking a payment company', () => {
  let server;
  let answer;
  let baseUrl;

  const ask = () =>
    createCompanyApi({
      company: 'TestPay',
      baseUrl,
      domain: 'example.com',
      timeoutMs: 500,
    })
      .ask('/pay?password=secret')
      .catch((error) => error);

  beforeEach(async () => {
    server = http.createServer((req, res) => answer(res));
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });
  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  it('says in one sentence that nobody answered, and after how long', async () => {
    answer = () => {};

    const error = await ask();

    expect(error).toBeInstanceOf(NoAnswerError);
    expect(error.message).toBe('TestPay did not answer in 0.5 seconds.');
  });

  it('also counts an answer that never ends', async () => {
    answer = (res) => res.write('{');

    expect(await ask()).toBeInstanceOf(NoAnswerError);
  });

  it('says that the company cannot be reached', async () => {
    await new Promise((resolve) => {
      server.close(resolve);
    });

    const error = await ask();

    expect(error).toBeInstanceOf(NoAnswerError);
    expect(error.message).toBe('TestPay cannot be reached (ECONNREFUSED).');
  });

  it.each([502, 503, 504])('status %i: the company is down', async (status) => {
    answer = (res) => res.writeHead(status).end();

    const error = await ask();

    expect(error).toBeInstanceOf(NoAnswerError);
    expect(error.message).toContain(String(status));
  });

  // One strange request must not switch off the company for everybody.
  it.each([400, 401, 500])('status %i: it has answered', async (status) => {
    answer = (res) => res.writeHead(status).end();

    const error = await ask();

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NoAnswerError);
    expect(error.message).not.toContain('secret');
  });
});
