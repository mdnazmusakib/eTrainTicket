/* global __ENV, __VU */
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import exec from 'k6/execution';
import http from 'k6/http';

// This file runs in k6, not in Node. runLoadTest.js starts it.

const API = `${__ENV.SERVER_URL}/api`;
/** Which half to run: "search", "seats", or empty for both. */
const ONLY = __ENV.ONLY;

const VISITORS = 30;
const SEATS_PER_VISITOR = 4;
/** After the 30 visitors and the 30 racers. */
const WARM_UP_USER = 60;
/** How often all visitors want the same seat, and the time between two rounds. */
const ROUNDS = 4;
const ROUND_SECONDS = 4;

// In the race, 409 is a right answer: only one visitor can get the seat.
const EXPECT_409 = {
  responseCallback: http.expectedStatuses(201, 409),
};

const winners = new Counter('race_winners');

/** Slowly up to 30 visitors, like a normal evening. */
const searchScenario = {
  executor: 'ramping-vus',
  exec: 'search',
  stages: [
    { duration: '40s', target: VISITORS },
    { duration: '60s', target: VISITORS },
    { duration: '20s', target: 0 },
  ],
  gracefulRampDown: '5s',
};
const seatsStart = ONLY === 'seats' ? 0 : 130;
/** 30 visitors take 120 different seats of one train. */
const holdScenario = {
  executor: 'per-vu-iterations',
  exec: 'holdOwnSeat',
  vus: VISITORS,
  iterations: SEATS_PER_VISITOR,
  startTime: `${seatsStart}s`,
  maxDuration: '40s',
};
/** 30 visitors want one seat at the same moment. */
const raceScenario = {
  executor: 'per-vu-iterations',
  exec: 'raceForSeat',
  vus: VISITORS,
  iterations: 1,
  startTime: `${seatsStart + 45}s`,
  maxDuration: '60s',
};

const SEARCH_LIMITS = {
  'http_req_duration{scenario:search}': ['p(95)<800'],
  'http_req_failed{scenario:search}': ['rate<0.01'],
  'checks{scenario:search}': ['rate>0.99'],
};
const SEAT_LIMITS = {
  'http_req_duration{scenario:hold}': ['p(95)<1000'],
  'http_req_failed{scenario:hold}': ['rate<0.01'],
  'checks{scenario:hold}': ['rate>0.99'],
  'http_req_duration{scenario:race}': ['p(95)<1000'],
  'http_req_failed{scenario:race}': ['rate<0.01'],
  race_winners: [`count==${ROUNDS}`],
};

export const options = {
  scenarios: {
    ...(ONLY !== 'seats' && { search: searchScenario }),
    ...(ONLY !== 'search' && { hold: holdScenario, race: raceScenario }),
  },
  // k6 ends with an error when one of these is broken (approved 2026-12-16).
  thresholds: {
    ...(ONLY !== 'seats' && SEARCH_LIMITS),
    ...(ONLY !== 'search' && SEAT_LIMITS),
  },
  summaryTrendStats: ['min', 'med', 'p(95)', 'max'],
  setupTimeout: '120s',
};

/** Like Vercel: the address of the visitor, and the secret that proves it. */
const fromVisitor = (index) => ({
  'Content-Type': 'application/json',
  'X-Forwarded-For': `203.0.113.${index + 1}`,
  'X-Origin-Secret': __ENV.ORIGIN_SECRET,
});

/**
 * Logs all test users in. WHY before the measurement: the password check is slow
 * on purpose, so it would hide how fast the search is.
 */
export function setup() {
  const data = http.get(`${__ENV.SERVER_URL}/test/data`).json();
  const answers = http.batch(
    data.phones.map((phone, index) => [
      'POST',
      `${API}/auth/login`,
      JSON.stringify({ phone, password: data.password }),
      { headers: fromVisitor(index) },
    ]),
  );
  const tokens = answers.map((answer, index) => {
    if (answer.status !== 200) {
      exec.test.abort(`Login of test user ${index}: ${answer.status}`);
    }
    return answer.json('accessToken');
  });

  const session = { ...data, tokens };
  warmUp(session);

  return session;
}

/**
 * One hold that is given back, and some searches together. WHY: a server that has just
 * started still opens its database connections. Online, it has done this long before
 * 30 people come together.
 */
function warmUp(data) {
  const me = asUser(data, WARM_UP_USER);
  const { id } = hold(data, WARM_UP_USER, data.raceSeats[0]).json('booking');
  http.post(`${API}/bookings/${id}/release`, null, me);
  http.batch(
    data.routes.map(({ from, to }) => [
      'GET',
      `${API}/trips?from=${from}&to=${to}&date=${data.date}`,
      null,
      me,
    ]),
  );
}

/** Every virtual user is another person, so nobody reaches the limit of somebody else. */
const getVisitor = () => __VU - 1;

const asUser = ({ tokens }, visitor) => ({
  headers: {
    ...fromVisitor(visitor),
    Authorization: `Bearer ${tokens[visitor]}`,
  },
});

export function search(data) {
  const { from, to } =
    data.routes[Math.floor(Math.random() * data.routes.length)];
  const answer = http.get(
    `${API}/trips?from=${from}&to=${to}&date=${data.date}`,
    asUser(data, getVisitor()),
  );

  check(answer, {
    'the search finds trains': ({ status, body }) =>
      status === 200 && JSON.parse(body).trips.length > 0,
  });
  // People read the list. It also keeps everybody below 60 searches a minute.
  sleep(1.2 + Math.random());
}

const hold = (data, visitor, seat, more) =>
  http.post(
    `${API}/bookings`,
    JSON.stringify({ ...data.journey, seats: [seat] }),
    { ...asUser(data, visitor), ...more },
  );

export function holdOwnSeat(data) {
  const visitor = exec.scenario.iterationInTest % VISITORS;
  const answer = hold(
    data,
    visitor,
    data.ownSeats[exec.scenario.iterationInTest],
  );

  check(answer, { 'the seat is held': ({ status }) => status === 201 });
  sleep(0.5 + Math.random());
}

export function raceForSeat(data) {
  const racer = exec.scenario.iterationInTest;
  // A clock time, so that all 30 start together in every round.
  const firstRoundAt = Math.ceil(exec.scenario.startTime / 1000) * 1000 + 3000;

  for (let round = 0; round < ROUNDS; round += 1) {
    const waitMs = firstRoundAt + round * ROUND_SECONDS * 1000 - Date.now();
    sleep(Math.max(0, waitMs / 1000));
    const answer = hold(
      data,
      VISITORS + racer,
      data.raceSeats[round],
      EXPECT_409,
    );
    if (answer.status === 201) {
      winners.add(1);
    }
  }
}
