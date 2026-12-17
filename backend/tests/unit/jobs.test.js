const cron = require('node-cron');

const { createJobs, startJobs } = require('../../src/jobs');

describe('jobs (BR-37)', () => {
  let schedule;

  beforeEach(() => {
    schedule = jest.fn();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it('ends holds and seat changes, asks for payments, cancels bookings, pays refunds, looks for free seats and sends emails every minute, and creates trips every day', () => {
    const jobs = createJobs({});

    expect(jobs.map((job) => job.schedule)).toEqual([
      '* * * * *',
      '* * * * *',
      '* * * * *',
      '* * * * *',
      '* * * * *',
      '* * * * *',
      '* * * * *',
      '0 3 * * *',
    ]);
    expect(jobs.every((job) => cron.validate(job.schedule))).toBe(true);
  });

  it('pays the refunds back (BR-41)', async () => {
    const refundService = { payDue: jest.fn(async () => {}) };
    const job = createJobs({ refundService }).find(
      ({ name }) => name === 'pay refunds back',
    );

    await job.run();

    expect(refundService.payDue).toHaveBeenCalledTimes(1);
  });

  it('goes on with the bookings of cancelled trips (R22.11)', async () => {
    const tripCancellationService = { cancelBookings: jest.fn(async () => {}) };
    const job = createJobs({ tripCancellationService }).find(
      ({ name }) => name === 'cancel bookings of cancelled trips',
    );

    await job.run();

    expect(tripCancellationService.cancelBookings).toHaveBeenCalledTimes(1);
  });

  it('runs a job at the start, and plans it in the time of Bangladesh', () => {
    const run = jest.fn(async () => {});

    startJobs([{ name: 'test', schedule: '0 3 * * *', run }], schedule);

    expect(run).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledWith('0 3 * * *', expect.any(Function), {
      name: 'test',
      timezone: 'Asia/Dhaka',
      noOverlap: true,
    });
    schedule.mock.calls[0][1]();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('never stops the server when a job fails', async () => {
    const run = () => Promise.reject(new Error('simulated'));

    startJobs([{ name: 'test', schedule: '* * * * *', run }], schedule);

    await expect(schedule.mock.calls[0][1]()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      'Job "test" failed:',
      expect.stringContaining('simulated'),
    );
  });

  it('can be stopped: no new run, and the running one finishes', async () => {
    const task = { stop: jest.fn() };
    schedule.mockReturnValue(task);
    let finishRun;
    const run = () =>
      new Promise((resolve) => {
        finishRun = resolve;
      });
    const stopJobs = startJobs(
      [{ name: 'test', schedule: '* * * * *', run }],
      schedule,
    );
    let hasStopped = false;

    const stopping = stopJobs().then(() => {
      hasStopped = true;
    });
    await new Promise(setImmediate);

    expect(task.stop).toHaveBeenCalledTimes(1);
    expect(hasStopped).toBe(false);
    finishRun();
    await stopping;
  });
});
