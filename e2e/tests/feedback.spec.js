const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  PASSWORD,
  expectFits,
  finishJourney,
  getDay,
  holdFirstSeat,
  logIn,
  openSeats,
  readLastMail,
  registerAndVerify,
} = require('../helpers');

// R11.2, R11.3, R11.5: from the email after the journey to the stars that the
// next passenger sees.
test('a passenger rates a journey, and everybody sees the stars', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const photo = (target, name) =>
    target.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  await page.setViewportSize({ width: 375, height: 800 });
  const passenger = await registerAndVerify(page, request);
  // Another class than the other tests: they count free seats at the same time.
  await openSeats(page, /^First Chair/);
  await holdFirstSeat(page);
  await page.getByRole('button', { name: 'Proceed to payment' }).click();
  await page.getByRole('button', { name: /^Pay ৳/ }).click();
  await expect(page.getByRole('link', { name: 'View ticket' })).toBeVisible();

  await test.step('the link in the email needs a login first', async () => {
    await readLastMail(request, passenger.email);
    await finishJourney(request, passenger.email);
    const { subject, text } = await readLastMail(request, passenger.email);
    expect(subject).toMatch(/^How was your journey\? .*\(741\)$/);
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page.getByRole('link', { name: 'Register' })).toBeVisible();

    await page.goto(text.match(/http\S+\/feedback/)[0]);
    await page.getByLabel('Mobile number').fill(passenger.phone);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();

    await expect(
      page.getByRole('heading', { name: 'How was your journey?' }),
    ).toBeVisible();
  });

  await test.step('who has missed the email starts in my bookings', async () => {
    await page.getByRole('link', { name: 'My bookings' }).first().click();
    await expect(
      page.getByRole('link', { name: 'Rate this journey' }),
    ).toBeVisible();
    await expectFits(page);
    await photo(page, '0-past-ticket');
    await page.getByRole('link', { name: 'Make a complaint' }).click();

    await expect(
      page.getByRole('heading', { name: 'Make a complaint' }),
    ).toBeFocused();
    await expect(page.getByRole('textbox').first()).toHaveAccessibleName(
      /^Complaint/,
    );
  });

  await test.step('the stars work with the keyboard, and it is sent', async () => {
    await page.getByRole('radio', { name: /^3 stars/ }).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: /^4 stars/ })).toBeChecked();
    await page.getByLabel(/^Complaint/).fill('The fan was broken.');
    await expectFits(page);
    await photo(page, '1-form');
    await page.getByRole('button', { name: 'Send feedback' }).click();

    await expect(
      page.getByRole('heading', { name: 'Thank you for your feedback' }),
    ).toBeFocused();
    await expect(page.getByText(/You gave 4 stars/)).toBeVisible();
  });

  await test.step('my bookings shows the stars, and no second form', async () => {
    await page.getByRole('link', { name: 'My bookings' }).last().click();

    await expect(
      page.getByText('You gave this journey 4 stars.'),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Rate this journey|Make a complaint/ }),
    ).toHaveCount(0);
    await photo(page, '2-my-bookings');
  });

  await test.step('the search and the train page have the stars', async () => {
    await page.goto(`/search?from=CGP&to=DAC&date=${getDay(1)}&class=SHOVAN`);
    const trains = page.getByRole('listitem');
    await expect(trains.filter({ hasText: '(741)' }).first()).toContainText(
      '4.0 out of 5 · 1 rating',
    );
    await expect(trains.filter({ hasText: '(701)' }).first()).toContainText(
      'No ratings yet',
    );
    await expectFits(page);
    await photo(page, '3-search');

    await page.goto('/trains/741');
    await expect(page.getByText('4.0 out of 5')).toBeVisible();
    await expect(page.getByText('The fan was broken.')).toHaveCount(0);
    await photo(page, '4-train');
  });

  const context = await browser.newContext({
    viewport: { width: 375, height: 800 },
  });
  const admin = await context.newPage();

  await test.step('only the admin reads the complaint', async () => {
    await logIn(admin, ADMIN);
    await admin.getByRole('link', { name: 'Passenger feedback' }).click();
    await admin.getByLabel(/^Train number/).fill('741');
    await admin.getByLabel('Only with a complaint').check();
    await admin.getByRole('button', { name: 'Show', exact: true }).click();

    // First the URL: before the filter, the same feedback was already there.
    await expect(admin).toHaveURL(/train=741&complaints=true/);
    await expect(admin.getByRole('listitem')).toContainText(
      'Complaint: The fan was broken.',
    );
    await expectFits(admin);
    await photo(admin, '5-admin');
  });

  await context.close();
});
