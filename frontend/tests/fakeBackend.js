/**
 * Replaces fetch. Tests must not need a running backend.
 *
 * @param {Record<string, (request: { body: any, token: string | undefined }) => [number, object?] | Promise<[number, object?]>>} routes
 *   "POST /auth/login" -> a function that returns [status, body]
 */
export function fakeBackend(routes) {
  global.fetch = jest.fn(
    async (url, { method = 'GET', body, headers } = {}) => {
      const name = `${method} ${url.replace('/api', '')}`;
      if (!routes[name]) {
        throw new Error(`The test has no answer for ${name}`);
      }

      const [status, answer] = await routes[name]({
        body: body && JSON.parse(body),
        token: headers?.Authorization?.replace('Bearer ', ''),
      });

      return {
        ok: status < 400,
        status,
        json: async () => {
          if (answer === undefined) {
            throw new SyntaxError('Unexpected end of JSON input');
          }
          return answer;
        },
      };
    },
  );
}

/** How often the page called this endpoint. */
export function countCalls(path) {
  return global.fetch.mock.calls.filter(([url]) => url === `/api${path}`)
    .length;
}
