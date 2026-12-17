const request = require('supertest');

const { createApp } = require('../../src/app');
const { createPrismaClient } = require('../../src/lib/prisma');
const { createHealthService } = require('../../src/services/health.service');
const { createTestClient } = require('../helpers/testDatabase');

// The health check needs no database and no real secret.
const app = createApp({ jwtSecret: 'not-used-here', paymentGateways: {} });

// Supertest runs the app on a temporary free port, so server.js is not needed.
describe('GET /api/health', () => {
  it('returns 200 with the body { status: "ok" }', async () => {
    // Arrange
    const url = '/api/health';

    // Act
    const response = await request(app).get(url);

    // Assert
    expect(response.status).toBe(200);
    // toEqual fails on extra fields too, so the endpoint cannot leak server details unnoticed.
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns JSON', async () => {
    // Arrange
    const url = '/api/health';

    // Act
    const response = await request(app).get(url);

    // Assert: a regex, because Express adds "; charset=utf-8" after the type.
    expect(response.headers['content-type']).toMatch(/application\/json/);
  });

  it('returns 404 without the /api prefix', async () => {
    // Arrange
    const urlWithoutPrefix = '/health';

    // Act
    const response = await request(app).get(urlWithoutPrefix);

    // Assert
    expect(response.status).toBe(404);
  });

  it('returns 404 for POST, because only GET is defined', async () => {
    // Arrange
    const url = '/api/health';

    // Act
    const response = await request(app).post(url);

    // Assert
    expect(response.status).toBe(404);
  });
});

describe('GET /api/health/ready', () => {
  /** @param {import('@prisma/client').PrismaClient} prisma */
  async function ask(prisma, options) {
    const healthService = createHealthService({ prisma, ...options });
    const { status, body } = await request(
      createApp({ healthService, paymentGateways: {} }),
    ).get('/api/health/ready');
    return { status, body };
  }

  it('says ready when the database answers', async () => {
    const prisma = createTestClient();

    expect(await ask(prisma)).toEqual({
      status: 200,
      body: { status: 'ready' },
    });
    await prisma.$disconnect();
  });

  it('tells the version of our code, for the deployment', async () => {
    const services = { healthService: { isReady: async () => true } };
    const ask = async (settings) =>
      request(createApp({ ...services, paymentGateways: {} }, settings)).get(
        '/api/health/ready',
      );

    expect((await ask({ commit: 'abc123' })).headers['x-commit']).toBe(
      'abc123',
    );
    expect((await ask({})).headers).not.toHaveProperty('x-commit');
  });

  it('says not ready when there is no database, and shows no details', async () => {
    // Port 1: nothing listens there.
    const prisma = createPrismaClient('postgresql://nobody@127.0.0.1:1/none');

    expect(await ask(prisma)).toEqual({
      status: 503,
      body: { status: 'not ready' },
    });
    await prisma.$disconnect();
  });

  it('does not wait for a database that hangs', async () => {
    const prisma = { $queryRaw: () => new Promise(() => {}) };

    expect((await ask(prisma, { timeoutMs: 50 })).status).toBe(503);
  });
});
