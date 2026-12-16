const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  expectFits,
  getDay,
  holdFirstSeat,
  logIn,
  registerAndVerify,
} = require('../helpers');

// R25: the organizer adds an XTRA coach, and a passenger buys a seat in it.
test('an XTRA coach: added, sold with its own price, and not refundable', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const day = getDay(1);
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

  const plan = organizerPage
    .getByRole('listitem')
    .filter({ hasText: '(703)' })
    .last();
  await test.step('the organizer adds a coach', async () => {
    // A new role ends the old login.
    await organizerPage.context().clearCookies();
    await logIn(organizerPage, organizer);
    await organizerPage.goto('/organizer');
    await organizerPage.getByLabel('Train number').fill('703');
    await organizerPage.getByLabel('Class').selectOption('SHOVAN');
    await organizerPage.getByLabel('First day').fill(day);
    await organizerPage.getByLabel('Last day').fill(day);
    await organizerPage
      .getByRole('button', { name: 'Add XTRA coaches' })
      .click();
    await expect(plan).toContainText('XTRA-K');
    await expectFits(organizerPage);
    await photo(organizerPage, '1-organizer');
  });

  await registerAndVerify(page, request);
  await test.step('the passenger sees the price and the rule, and buys', async () => {
    await page.goto(`/search?from=CGP&to=DAC&date=${day}&class=SHOVAN`);
    const train = page.getByRole('listitem').filter({ hasText: '(703)' });
    await expect(train.getByRole('link', { name: /^Shovan ৳/ })).toContainText(
      '৳403',
    );
    await photo(page, '2-search');
    await train.getByRole('link', { name: /^Shovan XTRA ৳479/ }).click();
    await expect(page.getByText(/This ticket is not refundable/)).toBeVisible();
    await expectFits(page);
    await photo(page, '3-seats');

    expect(await holdFirstSeat(page)).toMatch(/^XTRA-K/);
    await expect(page.getByText(/This ticket is not refundable/)).toBeVisible();
    await expectFits(page);
    await photo(page, '4-booking');
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await page.getByRole('button', { name: 'Pay ৳479' }).click();
    await expect(page.getByRole('link', { name: 'View ticket' })).toBeVisible();
  });

  await test.step('the ticket cannot be cancelled', async () => {
    await page.goto('/bookings');
    const booking = page.getByRole('listitem').filter({ hasText: '(703)' });
    await expect(booking).toContainText('Shovan XTRA: XTRA-K');
    await expect(booking).toContainText('This ticket is not refundable.');
    await expect(
      booking.getByRole('link', { name: 'Cancel ticket' }),
    ).toHaveCount(0);
    await photo(page, '5-my-bookings');
  });

  await test.step('the organizer cannot take the coach away any more', async () => {
    await plan.getByRole('button', { name: /^Remove/ }).click();
    await expect(
      organizerPage.getByText(/1 coach with passengers stays/),
    ).toBeVisible();
    await expectFits(organizerPage);
    await photo(organizerPage, '6-organizer-after');
  });
});
