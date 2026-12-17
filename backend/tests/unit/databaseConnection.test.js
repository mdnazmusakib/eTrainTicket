const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');

const { toConnection } = require('../../src/lib/databaseConnection');

const ONLINE =
  'postgresql://etrain_app.abcd:hidden@db.example.com:5432/postgres';

describe('toConnection', () => {
  let folder;
  let certificate;

  beforeAll(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'etrain-test-'));
    certificate = path.join(folder, 'ca.crt');
    fs.writeFileSync(certificate, 'the certificate');
  });

  afterAll(() => {
    fs.rmSync(folder, { recursive: true });
  });

  it.each(['localhost', '127.0.0.1', '[::1]'])(
    'needs no encryption for %s',
    (host) => {
      const url = `postgresql://user:hidden@${host}:5432/etrain_dev`;

      expect(toConnection(url, certificate)).toEqual({
        connectionString: url,
        options: '-c timezone=UTC',
      });
    },
  );

  it('always checks the certificate of an online database, and uses 7 connections at most', () => {
    expect(toConnection(ONLINE, certificate)).toEqual({
      connectionString: ONLINE,
      ssl: { ca: 'the certificate', rejectUnauthorized: true },
      max: 7,
    });
  });

  it.each(['sslmode=disable', 'sslmode=no-verify', 'ssl=0'])(
    'does not let "%s" in the address switch this off',
    (words) => {
      expect(toConnection(`${ONLINE}?${words}`, certificate)).toEqual(
        toConnection(ONLINE, certificate),
      );
    },
  );

  it.each(['localhost.example.com', '127.0.0.1.example.com', '10.0.0.5'])(
    'does not think that %s is this PC',
    (host) => {
      const url = `postgresql://user:hidden@${host}/x`;

      expect(toConnection(url, certificate).ssl.rejectUnauthorized).toBe(true);
    },
  );

  it('stops when the certificate is missing', () => {
    expect(() => toConnection(ONLINE, path.join(folder, 'no.crt'))).toThrow(
      'certificate of the online database is missing',
    );
  });

  it('sends nothing to a server that does not want encryption', async () => {
    const received = [];
    // An attacker in the middle could answer "N": no encryption here.
    const server = net.createServer((socket) => {
      socket.on('error', () => {});
      socket.on('data', (data) => {
        received.push(data);
        socket.write('N');
      });
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const connection = toConnection(ONLINE, certificate);
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        ...connection,
        connectionString: `postgresql://spy:hidden@127.0.0.1:${server.address().port}/x`,
      }),
    });

    await expect(prisma.$queryRaw`SELECT 1`).rejects.toThrow(/SSL/);
    // Only the question "can we encrypt?" (8 bytes), and no name or password.
    expect(Buffer.concat(received)).toHaveLength(8);

    await prisma.$disconnect();
    await new Promise((done) => server.close(done));
  });
});
