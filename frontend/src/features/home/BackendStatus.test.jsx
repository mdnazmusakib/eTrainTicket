import { render, screen } from '@testing-library/react';

import BackendStatus from './BackendStatus';

// Tests must not need a running backend, so a fake fetch decides every answer.
const realFetch = global.fetch;

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = realFetch;
});

describe('BackendStatus', () => {
  it('shows "checking" first, then "online" when the backend answers ok', async () => {
    // Arrange
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'ok' }),
    });

    // Act
    render(<BackendStatus />);

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent(
      'Backend: checking...',
    );
    expect(await screen.findByText('Backend: online')).toBeInTheDocument();
    expect(global.fetch.mock.calls[0][0]).toBe('/api/health');
  });

  it('shows "offline" when the network request fails', async () => {
    // Arrange: fetch throws this error when it cannot connect.
    global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));

    // Act
    render(<BackendStatus />);

    // Assert
    expect(await screen.findByText('Backend: offline')).toBeInTheDocument();
  });

  it('shows "offline" when the server answers with status 500', async () => {
    // Arrange: the body says ok on purpose, so only the status code can make this pass.
    global.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ status: 'ok' }),
    });

    // Act
    render(<BackendStatus />);

    // Assert
    expect(await screen.findByText('Backend: offline')).toBeInTheDocument();
  });

  it('shows "offline" when the answer is 200 but not the health answer', async () => {
    // Arrange
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'something else' }),
    });

    // Act
    render(<BackendStatus />);

    // Assert
    expect(await screen.findByText('Backend: offline')).toBeInTheDocument();
  });
});
