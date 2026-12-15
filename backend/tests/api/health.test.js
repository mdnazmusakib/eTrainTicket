const request = require('supertest');

const { createApp } = require('../../src/app');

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
