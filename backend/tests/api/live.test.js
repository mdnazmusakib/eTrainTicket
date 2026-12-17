const http = require('node:http');

const { checkLimits, checkWebsite } = require('../../live/checks');
const {
  findServerVersion,
  findWebsiteVersion,
} = require('../../live/versions');
const { createApp } = require('../../src/app');
const { startSeatUpdates } = require('../../src/realtime/seatUpdates');
const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { createFakeVercel } = require('../helpers/fakeVercel');
const { createTestApp } = require('../helpers/testApp');
const {
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { FIVE_TRAINS } = require('../helpers/testTrains');

const stations = require('../../../data/stations.json');

const SECRET = 'a-test-secret-that-protects-nothing-real';
const FILES = {
  '/index.html': '<meta name="commit" content="abc123" /><div id="root"></div>',
  '/assets/index.js': 'run()',
};

/** The whole way, like online: visitor -> vercel.json -> our real server. */
describe('the live website (R28.6, R15.2)', () => {
  let prisma;
  const open = [];

  const listen = async (server) => {
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    open.push(server);
    return `127.0.0.1:${server.address().port}`;
  };

  /** @param {{ settings?: object, originSecret?: string }} [wrong] what is wrong in this website */
  const goLive = async ({ settings = {}, originSecret = SECRET } = {}) => {
    const { services } = createTestApp({
      prisma,
      now: () => new Date(),
      paymentGateways: {},
    });
    const api = http.createServer(
      createApp(services, { originSecret, commit: 'abc123' }),
    );
    const serverHost = await listen(api);
    const front = http.createServer(
      createFakeVercel({
        env: { SERVER_HOST: serverHost, ORIGIN_SECRET: SECRET, ...settings },
        files: FILES,
        visitor: '198.51.100.7',
      }),
    );
    const website = `http://${await listen(front)}`;
    const io = startSeatUpdates({
      ...services,
      httpServer: api,
      allowedOrigin: website,
    });
    open.push(io);

    return { website, server: `http://${serverHost}` };
  };

  const wrongOnes = (results) =>
    results.filter(({ isGood }) => !isGood).map(({ text }) => text);

  beforeAll(async () => {
    prisma = createTestClient();
    await clearReferenceData(prisma);
    await seedReferenceData(prisma, { stations, trains: FIVE_TRAINS });
  });

  afterEach(async () => {
    for (const server of open.splice(0).reverse()) {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections?.();
      });
    }
  });

  afterAll(() => prisma.$disconnect());

  it('finds nothing wrong in the website that we build', async () => {
    const live = await goLive();

    expect(wrongOnes(await checkWebsite(live))).toEqual([]);
    expect(wrongOnes(await checkLimits(live))).toEqual([]);
  });

  it('sees that the two secrets are not the same', async () => {
    const live = await goLive({ originSecret: 'another-secret-on-the-server' });

    // Then everybody shares one limit, and one attacker stops all visitors.
    expect(wrongOnes(await checkLimits(live))).toEqual([
      'a visitor of the website is counted alone',
    ]);
  });

  it('sees that Vercel does not know the name of the server', async () => {
    const live = await goLive();
    const broken = await goLive({ settings: { SERVER_HOST: undefined } });

    const wrong = wrongOnes(
      await checkWebsite({ website: broken.website, server: live.server }),
    );
    expect(wrong).toContain('the website reaches the server and the database');
    expect(wrong).toContain('the live line to the server is allowed (CSP)');
  });

  it('reads which version is online', async () => {
    const { website, server } = await goLive();

    expect(await findServerVersion(server)).toBe('abc123');
    expect(await findWebsiteVersion(website)).toBe('abc123');
  });

  it('never saves an answer of the API, but always the built files', async () => {
    const { website } = await goLive();

    const api = await fetch(`${website}/api/stations`);
    const file = await fetch(`${website}/assets/index.js`);
    expect(api.headers.get('cache-control') ?? '').not.toMatch(
      /public|s-maxage/,
    );
    expect(file.headers.get('cache-control')).toMatch(/immutable/);
  });
});
