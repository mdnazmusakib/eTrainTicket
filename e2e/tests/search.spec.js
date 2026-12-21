const { expect, test } = require('@playwright/test');

const {
  PASSWORD,
  clickInHeader,
  createPerson,
  getDay,
  logIn,
  register,
} = require('../helpers');

async function searchTrains(page, { from, to, date }) {
  await page.getByLabel('From').fill(from);
  await page.getByLabel('To', { exact: true }).fill(to);
  await page.getByLabel('Date').fill(date);
  // Waits until the dropdown is open and has this class.
  await page.getByLabel('Class').selectOption('Shovan Chair');
  await page.getByRole('button', { name: 'Search trains' }).click();
}

test('a user searches, changes the day, and reads a timetable', async ({
  page,
}) => {
  // Train 741 leaves Chattogram every day at 23:30.
  const turna = page.getByRole('listitem').filter({ hasText: '(741)' }).first();

  await test.step('a guest must log in first, and comes back to the search', async () => {
    const person = createPerson();
    await register(page, person);
    await clickInHeader(page, 'Log out');
    await expect(
      page.getByRole('link', { name: 'Log in to search' }),
    ).toBeVisible();

    await page.goto(`/search?from=CGP&to=DAC&date=${getDay(3)}&class=AC_B`);
    await page.getByLabel('Mobile number').fill(person.phone);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(turna).toBeVisible();
    await expect(page).toHaveURL(/class=AC_B/);
  });

  await test.step('search with a Bangla name', async () => {
    await page.goto('/');
    await expect(page.getByLabel('Class')).toBeDisabled();
    await searchTrains(page, {
      from: 'চট্টগ্রাম',
      to: 'Dhaka',
      date: getDay(3),
    });

    await expect(
      page.getByRole('heading', { name: 'Chattogram to Dhaka' }),
    ).toBeVisible();
    await expect(turna).toContainText('23:30');
    await expect(turna).toContainText('(+1 day)');
    await expect(turna).toContainText('৳');
  });

  await test.step('the seats of another class, and back to the trains', async () => {
    await turna.getByRole('link', { name: /AC Berth/ }).click();

    await expect(page).toHaveURL(/class=AC_B/);
    await expect(page.getByRole('button', { name: /UP-18, / })).toBeVisible();
    await page.goBack();
  });

  await test.step('next day, and a reload keeps the search', async () => {
    await page.getByRole('button', { name: 'Next day' }).click();
    await expect(page).toHaveURL(new RegExp(`date=${getDay(4)}`));
    await page.reload();
    await expect(turna).toBeVisible();
  });

  await test.step('middle of the route: Feni to Laksam', async () => {
    await page.getByRole('button', { name: 'Change search' }).click();
    await searchTrains(page, { from: 'Feni', to: 'Laksam', date: getDay(5) });

    await expect(
      page.getByRole('heading', { name: 'Feni to Laksam' }),
    ).toBeVisible();
    // More than 48 hours before, only journeys to the last station are sold.
    await expect(page.getByText('No seats available').first()).toBeVisible();
  });

  await test.step('timetable and last searches', async () => {
    await turna.getByRole('link', { name: /Turna/ }).click();
    await expect(page.getByRole('row', { name: /Feni/ })).toContainText('+1');

    await page.goto('/');
    await expect(
      page.getByRole('link', { name: /Feni to Laksam/ }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Chattogram to Dhaka/ }),
    ).toBeVisible();
  });
});

// Only a real browser knows where things are on the screen.
test('every seat has its place, and the timetable fits on a phone', async ({
  page,
}) => {
  await register(page, createPerson());
  await page.goto(`/search?from=CGP&to=DAC&date=${getDay(3)}&class=SNIGDHA`);
  await page
    .getByRole('link', { name: /^Snigdha/ })
    .first()
    .click();
  const coach = page.getByRole('group', { name: /^Seats of coach/ });
  const leftEdge = async (seat) => {
    const button = coach.getByRole('button', { name: new RegExp(`-${seat},`) });
    return (await button.boundingBox()).x;
  };
  // Seat 55 is alone in the last row, at the right window like seat 50.
  expect(await leftEdge('55')).toBe(await leftEdge('50'));

  // The next step: beside the seats on a computer, at the bottom of a phone.
  // This new user has no checked email yet, so it is not "Continue".
  const nextStep = page.getByRole('link', {
    name: 'Verify your email to book',
  });
  const seatsBox = await coach.boundingBox();
  expect((await nextStep.boundingBox()).x).toBeGreaterThan(
    seatsBox.x + seatsBox.width,
  );
  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole('heading', { level: 1 }).scrollIntoViewIfNeeded();
  await expect(nextStep).toBeInViewport({ ratio: 1 });

  await page.goto('/trains/741');
  const table = await page.getByRole('table').boundingBox();
  expect(table.x + table.width).toBeLessThanOrEqual(375);
});

test('the train information page finds a train by its number', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Train information' }).click();
  await page.getByLabel('Train name or number').fill('701');
  await page.getByRole('button', { name: 'Show train' }).click();

  await expect(
    page.getByRole('heading', { name: 'Subarna Express (701)' }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Chattogram/ })).toContainText(
    '07:00',
  );
  await expect(page.getByText('Does not run on Monday')).toBeVisible();
});

test('a logged-in user finds the last search on another device', async ({
  page,
  browser,
}) => {
  const person = createPerson();
  await register(page, person);
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: `Account of ${person.name}` }),
  ).toBeVisible();
  await searchTrains(page, {
    from: 'Chattogram',
    to: 'Dhaka',
    date: getDay(3),
  });
  await expect(
    page.getByRole('heading', { name: 'Chattogram to Dhaka' }),
  ).toBeVisible();

  const laptop = await (await browser.newContext()).newPage();
  await logIn(laptop, person);
  await laptop.goto('/');

  await expect(
    laptop.getByRole('link', { name: /Chattogram to Dhaka/ }),
  ).toBeVisible();
});
