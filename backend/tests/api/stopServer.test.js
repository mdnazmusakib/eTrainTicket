const { once } = require('node:events');
const http = require('node:http');

const { Server } = require('socket.io');

const { createStopServer } = require('../../src/lib/stopServer');

describe('stopping the server', () => {
  let order;
  let server;
  let answer;
  let needs;

  const open = () =>
    fetch(`http://127.0.0.1:${server.address().port}/`).then(
      async (response) => {
        order.push('answer');
        return response.text();
      },
    );

  beforeEach(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    order = [];
    server = http.createServer((req, res) => {
      answer = () => res.end('paid');
      server.emit('started');
    });
    const io = new Server(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    needs = {
      io,
      stopJobs: async () => {},
      prisma: { $disconnect: async () => order.push('database closed') },
      redis: { destroy: () => order.push('redis closed') },
      exit: (code) => order.push(`exit ${code}`),
    };
  });

  afterEach(() => {
    server.closeAllConnections();
    server.close();
    jest.restoreAllMocks();
  });

  it('first answers the open request, and only then closes the database', async () => {
    const started = once(server, 'started');
    const request = open();
    await started;

    const stopping = createStopServer(needs)();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(order).toEqual([]);
    // New visitors are no longer accepted.
    expect(server.listening).toBe(false);
    answer();

    expect(await request).toBe('paid');
    await stopping;
    expect(order.toSorted()).toEqual(
      ['answer', 'database closed', 'redis closed', 'exit 0'].toSorted(),
    );
    expect(order.at(-1)).toBe('exit 0');
  });

  it('waits for the running jobs', async () => {
    let finishJobs;
    const stopJobs = () =>
      new Promise((resolve) => {
        finishJobs = resolve;
      });

    const stopping = createStopServer({ ...needs, stopJobs })();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(order).toEqual([]);
    finishJobs();

    await stopping;
    expect(order).toEqual(['database closed', 'redis closed', 'exit 0']);
  });

  it('ends with an error code when something goes wrong', async () => {
    needs.prisma.$disconnect = () => Promise.reject(new Error('simulated'));

    await createStopServer(needs)();

    expect(order).toEqual(['exit 1']);
  });
});
