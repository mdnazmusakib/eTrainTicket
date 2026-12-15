const net = require('node:net');

const { connectRedis } = require('../../src/lib/redis');

/** Plays Redis: says OK to everything, and counts the PINGs. */
async function startFakeRedis() {
  const sockets = new Set();
  const fake = { pings: 0 };
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('data', (data) => {
      // Every command starts with "*" and the number of its words.
      for (const command of data
        .toString()
        .split(/^\*\d+\r\n/m)
        .slice(1)) {
        const isPing = command.includes('PING');
        fake.pings += isPing ? 1 : 0;
        socket.write(isPing ? '+PONG\r\n' : '+OK\r\n');
      }
    });
  });
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  return Object.assign(fake, {
    url: `redis://127.0.0.1:${server.address().port}`,
    cut: () => sockets.forEach((socket) => socket.resetAndDestroy()),
    close: () => server.close(),
  });
}

async function waitUntil(isTrue) {
  for (let i = 0; i < 200 && !isTrue(); i += 1) {
    await new Promise((resolve) => {
      setTimeout(resolve, 25);
    });
  }
}

describe('the connection to Redis (BR-31)', () => {
  let fake;
  let client;
  let lines;

  beforeEach(async () => {
    lines = [];
    const save = (line) => lines.push(line);
    jest.spyOn(console, 'log').mockImplementation(save);
    jest.spyOn(console, 'warn').mockImplementation(save);
    fake = await startFakeRedis();
    client = connectRedis(fake.url, { pingMs: 50 });
    await waitUntil(() => lines.length === 1);
  });
  afterEach(() => {
    client.destroy();
    fake.cut();
    fake.close();
    jest.restoreAllMocks();
  });

  it('asks "are you there?" again and again, so the connection is never quiet', async () => {
    await waitUntil(() => fake.pings >= 3);

    expect(fake.pings).toBeGreaterThanOrEqual(3);
  });

  it('connects again by itself after a cut, and says so', async () => {
    fake.cut();
    await waitUntil(() => lines.length === 3);

    expect(lines).toEqual([
      'Redis is connected.',
      expect.stringMatching(/^Redis is not available: /),
      'Redis is connected again.',
    ]);
    expect(await client.ping()).toBe('PONG');
  });
});
