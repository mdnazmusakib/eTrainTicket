const { randomInt } = require('node:crypto');

const { expect } = require('@playwright/test');

const PASSWORD = 'river-boat-42';

/** Created by backend/tests/helpers/e2eServer.js, only in the test database. */
const ADMIN = { phone: '01900000000', password: 'only-for-browser-tests' };

/** Every test needs new values, because each of them may be used only once. */
function createPerson() {
  const digits = randomInt(10_000_000, 100_000_000);

  return {
    name: 'Rahim Uddin',
    email: `rahim${digits}@example.com`,
    phone: `017${digits}`,
    nid: `12${digits}`,
  };
}

/** The day in Bangladesh, some days from now. Trips exist only for the next days. */
function getDay(daysFromNow) {
  const dhakaOffset = 6 * 60 * 60 * 1000;
  const moment = Date.now() + dhakaOffset + daysFromNow * 24 * 60 * 60 * 1000;

  return new Date(moment).toISOString().slice(0, 10);
}

/** Reads the newest email to this address from the fake mailbox of the e2e server. */
async function readLastMail(request, email) {
  const response = await request.get('http://127.0.0.1:3100/test/last-mail', {
    params: { to: email },
  });

  return response.json();
}

/** The paid journeys of this user are over now, and 1 hour has passed. */
async function finishJourney(request, email) {
  await request.post('http://127.0.0.1:3100/test/finish-journey', {
    params: { email },
  });
}

/** The refunds of this user are paid back now, and not after 10 minutes. */
async function payRefunds(request, email) {
  await request.post('http://127.0.0.1:3100/test/pay-refunds', {
    params: { email },
  });
}

/**
 * These standing passengers are on the train 899 now. It left Chattogram half an hour
 * ago, and the next stop is Feni.
 */
async function startTrain(request, people) {
  const emails = people.map(({ email }) => email).join(',');
  const response = await request.post(
    'http://127.0.0.1:3100/test/start-train',
    { params: { emails } },
  );

  expect(response.status()).toBe(204);
}

async function readCode(request, email) {
  const { text } = await readLastMail(request, email);

  return text.match(/\d{6}/)[0];
}

async function register(page, person) {
  await page.goto('/register');
  await page.getByLabel('Full name').fill(person.name);
  await page.getByLabel('Email').fill(person.email);
  await page.getByLabel('Mobile number').fill(person.phone);
  await page.getByLabel('NID number').fill(person.nid);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(
    page.getByRole('heading', { name: 'Verify your email' }),
  ).toBeVisible();
  // The pop-up with the code. account.spec.js uses the code in it.
  await page.getByRole('button', { name: 'Close' }).click();
}

async function verifyEmail(page, request, email) {
  await page.getByLabel('Code').fill(await readCode(request, email));
  await page.getByRole('button', { name: 'Verify' }).click();

  await expect(
    page.getByRole('heading', { name: 'Your email is verified' }),
  ).toBeVisible();
}

/**
 * Clicks a link or button of the header. On a phone, all of them are under "Menu".
 * On a wide screen, some are under the name of the user.
 */
async function clickInHeader(page, name) {
  const header = page.getByRole('banner');
  const role = name === 'Log out' ? 'button' : 'link';
  const item = header.getByRole(role, { name, exact: true });

  if (!(await item.isVisible())) {
    // A hidden button does not count here, so this is always only one of the two.
    await header
      .getByRole('button', { name: /^(Menu|Account of .+)$/ })
      .click();
  }
  await item.click();
}

/** Opens the login page and logs in. */
async function logIn(page, { phone, password = PASSWORD }) {
  await page.goto('/login');
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();

  // A wrong password would keep the login page.
  await expect(
    page.getByRole('heading', { name: 'Log in', exact: true }),
  ).toHaveCount(0);
}

/** Opens the seats of train 741 (Turna) tomorrow. All free seats are on sale then. */
async function openSeats(page, className) {
  await page.goto(`/search?from=CGP&to=DAC&date=${getDay(1)}&class=SHOVAN`);
  await page
    .getByRole('listitem')
    .filter({ hasText: '(741)' })
    .getByRole('link', { name: className })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Select seats' }),
  ).toBeVisible();
}

async function registerAndVerify(page, request) {
  const person = createPerson();
  await register(page, person);
  await verifyEmail(page, request, person.email);

  return person;
}

/** Chooses the first free seat, goes on, and returns its name. */
async function holdFirstSeat(page) {
  const seat = page
    .getByRole('group', { name: /^Seats of coach/ })
    .getByRole('button', { name: /Available$/ })
    .first();
  const name = await seat.getAttribute('aria-label');
  await seat.click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('timer')).toBeVisible();

  return name.split(',')[0];
}

/** Nothing may be wider than the phone. */
const expectFits = async (page) =>
  expect(
    await page.evaluate('document.documentElement.scrollWidth'),
  ).toBeLessThanOrEqual(375);

const getSeat = (page, label, state) =>
  page.getByRole('button', { name: `${label}, ${state}`, exact: true });

module.exports = {
  ADMIN,
  PASSWORD,
  clickInHeader,
  createPerson,
  expectFits,
  finishJourney,
  getDay,
  getSeat,
  holdFirstSeat,
  logIn,
  openSeats,
  payRefunds,
  readCode,
  readLastMail,
  register,
  registerAndVerify,
  startTrain,
  verifyEmail,
};
