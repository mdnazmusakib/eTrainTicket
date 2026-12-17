import { ApiError, apiRequest } from './apiClient';

const realFetch = global.fetch;

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = realFetch;
});

describe('apiRequest', () => {
  it('adds /api to the path, passes the options on and returns the JSON body', async () => {
    // Arrange
    const options = { method: 'POST' };
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ name: 'Dhaka' }),
    });

    // Act
    const body = await apiRequest('/stations', options);

    // Assert
    expect(body).toEqual({ name: 'Dhaka' });
    expect(global.fetch).toHaveBeenCalledWith('/api/stations', options);
  });

  it('keeps the headers of the caller when it sends a body', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    });

    await apiRequest('/payments', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'one' },
      body: { provider: 'TEST' },
      token: 'two',
    });

    expect(global.fetch.mock.calls[0][1]).toEqual({
      method: 'POST',
      body: '{"provider":"TEST"}',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'one',
        Authorization: 'Bearer two',
      },
    });
  });

  it('throws an ApiError with the status when the answer is not 2xx', async () => {
    // Arrange
    global.fetch.mockResolvedValue({ ok: false, status: 404 });

    // Act
    const error = await apiRequest('/stations').catch((caught) => caught);

    // Assert
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(404);
  });

  it('passes a network error on to the caller', async () => {
    // Arrange
    global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));

    // Act and Assert
    await expect(apiRequest('/stations')).rejects.toThrow('Failed to fetch');
  });
});
