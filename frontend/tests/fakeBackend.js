/**
 * Replaces fetch. Tests must not need a running backend.
 *
 * @param {Record<string, (request: { body: any, token: string | undefined, idempotencyKey?: string, query: Record<string, string> }) => [number, object?] | Promise<[number, object?]>>} routes
 *   "POST /auth/login" -> a function that returns [status, body]
 */
export function fakeBackend(routes) {
  global.fetch = jest.fn(
    async (url, { method = 'GET', body, headers } = {}) => {
      const fullPath = url.replace('/api', '');
      const [path, query] = fullPath.split('?');
      const name = `${method} ${fullPath}`;
      // A route without "?" answers for every query.
      const route = routes[name] ?? routes[`${method} ${path}`];
      if (!route) {
        throw new Error(`The test has no answer for ${name}`);
      }

      const [status, answer] = await route({
        body: body && JSON.parse(body),
        token: headers?.Authorization?.replace('Bearer ', ''),
        ...(headers?.['Idempotency-Key'] && {
          idempotencyKey: headers['Idempotency-Key'],
        }),
        ...(query && {
          query: Object.fromEntries(new URLSearchParams(query)),
        }),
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
