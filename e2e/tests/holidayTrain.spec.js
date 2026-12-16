const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  expectFits,
  getDay,
  holdFirstSeat,
  logIn,
  registerAndVerify,
} = require('../helpers');

// R2.3 and R22.10: the organizer creates a holiday train, and a passenger buys a seat.
test('a holiday train: created, sold with its own price, removed only where it is empty', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const day = getDay(4);
  const phone = { viewport: { width: 375, height: 800 } };
  const photo = (target, name) =>
    target.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  await page.setViewportSize(phone.viewport);

  const organizerPage = await (await browser.newContext(phone)).newPage();
  const organizer = await registerAndVerify(organizerPage, request);
  await test.step('the admin gives the role', async () => {
    const admin = await (await browser.newContext(phone)).newPage();
    await logIn(admin, ADMIN);
    await admin.goto('/admin');
    await admin.getByLabel('Mobile number').fill(organizer.phone);
    await admin.getByRole('button', { name: 'Find user' }).click();
    await admin.getByLabel('New role').selectOption('ORGANIZER');
    await admin.getByRole('button', { name: 'Save role' }).click();
    await expect(admin.getByText('The role is saved.')).toBeVisible();
  });

  const title = /^Eid Special \(9\d\d\)$/;
  await test.step('the organizer copies train 703', async () => {
    // A new role ends the old login.
    await organizerPage.context().clearCookies();
    await logIn(organizerPage, organizer);
    await organizerPage.goto('/organizer/holiday-trains');
    await organizerPage.getByLabel('Copy the route of').selectOption('703');
    await organizerPage.getByLabel('Name in English').fill('Eid Special');
    await organizerPage.getByLabel('Name in Bangla').fill('ঈদ স্পেশাল');
    await organizerPage.getByLabel('Start time').fill('21:30');
    await organizerPage.getByRole('checkbox', { name: /Laksam/ }).uncheck();
    // 5 hours and 45 minutes later, on the next day.
    await expect(
      organizerPage.getByRole('checkbox', { name: /Dhaka.*03:15\+1/ }),
    ).toBeVisible();
    await organizerPage.getByLabel('AC Berth').fill('1');
    await organizerPage.getByLabel('Shovan', { exact: true }).fill('3');
    await organizerPage.getByLabel('First day').fill(day);
    await organizerPage.getByLabel('Last day').fill(getDay(5));
    await expectFits(organizerPage);
    await photo(organizerPage, '1-form');
    await organizerPage
      .getByRole('button', { name: 'Create holiday train' })
      .click();
    await expect(
      organizerPage.getByRole('heading', { name: title }),
    ).toBeVisible();
    await expectFits(organizerPage);
    await photo(organizerPage, '2-list');
  });

  await registerAndVerify(page, request);
  await test.step('the passenger finds it, sees the rule, and pays', async () => {
    await page.goto(`/search?from=CGP&to=DAC&date=${day}&class=SHOVAN`);
    const train = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: title }) });
    await expect(train.getByText('Holiday train')).toBeVisible();
    await photo(page, '3-search');
    await train.getByRole('link', { name: /^Shovan ৳479/ }).click();
    await expect(page.getByText(/This ticket is not refundable/)).toBeVisible();

    await holdFirstSeat(page);
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await page.getByRole('button', { name: 'Pay ৳479' }).click();
    await expect(page.getByRole('link', { name: 'View ticket' })).toBeVisible();

    await page.goto('/bookings');
    const booking = page
      .getByRole('listitem')
      .filter({ hasText: 'Eid Special' });
    await expect(booking).toContainText('This ticket is not refundable.');
    await expect(
      booking.getByRole('link', { name: 'Cancel ticket' }),
    ).toHaveCount(0);
  });

  await test.step('the train information shows its period', async () => {
    await page.goto(`/search?from=CGP&to=DAC&date=${day}&class=SHOVAN`);
    await page.getByRole('link', { name: title }).click();
    await expect(page.getByText('Runs only')).toBeVisible();
    await expectFits(page);
    await photo(page, '4-train');
  });

  await test.step('only the empty day can be removed', async () => {
    await organizerPage
      .getByRole('button', { name: /^Remove holiday train/ })
      .click();
    await expect(
      organizerPage.getByText(/1 day removed\. 1 day with passengers stays/),
    ).toBeVisible();
    await expectFits(organizerPage);
    await photo(organizerPage, '5-removed');
  });
});
