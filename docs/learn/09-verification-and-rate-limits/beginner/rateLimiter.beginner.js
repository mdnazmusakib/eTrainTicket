// P2 subtask 2: verification and rate limits (2026-12-14).
// Study snapshot, not maintained, not imported by the app.
// It was src/lib/rateLimiter.js. It has known security bugs: see ../explanation.md.

const { TooManyRequestsError } = require('./errors');

function createRateLimiter({ now }) {
  const counters = {};

  async function hit(rule, who) {
    const key = rule.name + ':' + who;
    const time = now().getTime();

    let counter = counters[key];
    if (!counter || time >= counter.start + rule.windowMs) {
      counter = { start: time, count: 0 };
      counters[key] = counter;
    }

    if (counter.count >= rule.limit) {
      const waitMs = counter.start + rule.windowMs - time;
      throw new TooManyRequestsError(Math.ceil(waitMs / 1000));
    }
    counter.count = counter.count + 1;
  }

  return { hit };
}

module.exports = { createRateLimiter };
