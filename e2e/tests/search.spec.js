const { expect, test } = require('@playwright/test');

const { createPerson, logIn, register } = require('../helpers');

/** The day in Bangladesh, some days from now. Trips exist only for the next days. */
function getDay(daysFromNow) {
  const dhakaOffset = 6 * 60 * 60 * 1000;
  const moment = Date.now() + dhakaOffset + daysFromNow * 24 * 60 * 60 * 1000;

  return new Date(moment).toISOString().slice(0, 10);
}

async function searchTrains(page, { from, to, date }) {
  await page.getByLabel('From').fill(from);
  await page.getByLabel('To', { exact: true }).fill(to);
  await page.getByLabel('Date').fill(date);
  // Waits until the dropdown is open and has this class.
  await page.getByLabel('Class').selectOption('Shovan Chair');
  await page.getByRole('button', { name: 'Search trains' }).click();
}

test('a guest searches, changes the day, and reads a timetable', async ({
  page,
}) => {
  // Train 741 leaves Chattogram every day at 23:30.
  const turna = page.getByRole('listitem').filter({ hasText: '(741)' }).first();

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
    await turna.getByRole('link').click();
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

test('a logged-in user finds the last search on another device', async ({
  page,
  browser,
}) => {
  const person = createPerson();
  await register(page, person);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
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
