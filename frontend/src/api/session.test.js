import { countCalls, fakeBackend } from '../../tests/fakeBackend';
import {
  authorizedRequest,
  forgetSession,
  onSessionEnd,
  refreshSession,
  saveSession,
} from './session';

const realFetch = global.fetch;
const USER = { id: 1, name: 'Rahim Uddin' };

/** A backend that accepts only this access token. */
const myTickets =
  (validToken) =>
  ({ token }) =>
    token === validToken
      ? [200, { tickets: [] }]
      : [401, { error: { code: 'NOT_LOGGED_IN', message: 'Please log in.' } }];

describe('session', () => {
  beforeEach(() => saveSession({ accessToken: 'old', user: USER }));

  afterEach(async () => {
    await forgetSession();
    global.fetch = realFetch;
  });

  it('sends the access token', async () => {
    fakeBackend({ 'GET /tickets': myTickets('old') });

    expect(await authorizedRequest('/tickets')).toEqual({ tickets: [] });
  });

  it('gets a new token after a 401, and sends the request again', async () => {
    fakeBackend({
      'GET /tickets': myTickets('new'),
      'POST /auth/refresh': () => [200, { accessToken: 'new', user: USER }],
    });

    expect(await authorizedRequest('/tickets')).toEqual({ tickets: [] });
    expect(countCalls('/tickets')).toBe(2);
  });

  it('refreshes only once for several requests together', async () => {
    fakeBackend({
      'GET /tickets': myTickets('new'),
      'POST /auth/refresh': () => [200, { accessToken: 'new', user: USER }],
    });

    await Promise.all([
      authorizedRequest('/tickets'),
      authorizedRequest('/tickets'),
      authorizedRequest('/tickets'),
    ]);

    expect(countCalls('/auth/refresh')).toBe(1);
  });

  it('refreshes again later, when the next token is too old', async () => {
    fakeBackend({
      'POST /auth/refresh': () => [200, { accessToken: 'new', user: USER }],
    });

    await refreshSession();
    await refreshSession();

    expect(countCalls('/auth/refresh')).toBe(2);
  });

  it('does not try forever when the new token is refused too', async () => {
    fakeBackend({
      'GET /tickets': myTickets('never'),
      'POST /auth/refresh': () => [200, { accessToken: 'new', user: USER }],
    });

    await expect(authorizedRequest('/tickets')).rejects.toMatchObject({
      status: 401,
    });
    expect(countCalls('/tickets')).toBe(2);
  });

  it('reports the end of the login when the refresh gets a 401', async () => {
    const listener = jest.fn();
    onSessionEnd(listener);
    fakeBackend({
      'GET /tickets': myTickets('new'),
      'POST /auth/refresh': () => [401],
    });

    await expect(authorizedRequest('/tickets')).rejects.toMatchObject({
      status: 401,
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps the login when only the network is broken', async () => {
    const listener = jest.fn();
    onSessionEnd(listener);
    fakeBackend({
      'GET /tickets': myTickets('new'),
      'POST /auth/refresh': () => {
        throw new TypeError('Failed to fetch');
      },
    });

    await expect(authorizedRequest('/tickets')).rejects.toThrow(
      'Failed to fetch',
    );
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not refresh after another error', async () => {
    fakeBackend({ 'GET /tickets': () => [500] });

    await expect(authorizedRequest('/tickets')).rejects.toMatchObject({
      status: 500,
    });
    expect(countCalls('/auth/refresh')).toBe(0);
  });

  it('a refresh that is still running cannot bring the login back', async () => {
    let answerRefresh;
    const tokens = [];
    fakeBackend({
      'GET /tickets': ({ token }) => {
        tokens.push(token);
        return [200, {}];
      },
      'POST /auth/refresh': () =>
        new Promise((resolve) => {
          answerRefresh = resolve;
        }),
    });

    const running = refreshSession();
    const forgotten = forgetSession();
    answerRefresh([200, { accessToken: 'new', user: USER }]);
    await Promise.all([running, forgotten]);

    await authorizedRequest('/tickets');
    expect(tokens).toEqual([undefined]);
  });
});
