const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  expectFits,
  getDay,
  holdFirstSeat,
  logIn,
  payRefunds,
  readLastMail,
  registerAndVerify,
} = require('../helpers');

// R22.11: the admin cancels a train, and everybody gets all the money back.
test('the admin cancels a train, and the passenger gets 100% back', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  // A cancellation is final. So this test has its own day, and another one for a
  // second try. The other tests use 741 only tomorrow.
  const day = getDay(testInfo.retry === 0 ? 2 : 6);
  const searchUrl = `/search?from=CGP&to=DAC&date=${day}&class=SHOVAN`;
  const phone = { viewport: { width: 375, height: 800 } };
  const photo = (target, name) =>
    target.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  const trainCard = (target) =>
    target.getByRole('listitem').filter({ hasText: '(741)' });

  await page.setViewportSize(phone.viewport);
  const passenger = await registerAndVerify(page, request);
  await page.goto(searchUrl);
  await trainCard(page)
    .getByRole('link', { name: /^Shovan ৳/ })
    .click();
  const seatsUrl = page.url();
  await holdFirstSeat(page);
  await page.getByRole('button', { name: 'Proceed to payment' }).click();
  const payButton = page.getByRole('button', { name: /^Pay ৳/ });
  const price = (await payButton.textContent()).replace('Pay ', '');
  await payButton.click();
  await expect(page.getByRole('link', { name: 'View ticket' })).toBeVisible();
  const bookingUrl = page.url();
  // This page stays open while the admin cancels the train.
  await page.goto(seatsUrl);
  await expect(
    page.getByRole('button', { name: /Available$/ }).first(),
  ).toBeVisible();

  const admin = await (await browser.newContext(phone)).newPage();
  await logIn(admin, ADMIN);
  await test.step('the admin sees who loses something, and cancels', async () => {
    await admin.goto('/admin/trips');
    await admin.getByLabel('Date').fill(day);
    await admin.getByLabel('Train number').fill('741');
    await admin.getByRole('button', { name: 'Find train' }).click();
    const found = admin.getByRole('region', { name: 'Found train' });
    await expect(found).toContainText(price);
    await found.getByRole('button', { name: 'Cancel this train' }).click();
    await expect(found).toContainText('You cannot undo this.');
    await expectFits(admin);
    await photo(admin, '1-admin-asks');

    await found.getByLabel('Reason').fill('Flood near Feni');
    await found.getByRole('button', { name: 'Yes, cancel this train' }).click();
    await expect(found).toContainText('This train is cancelled');
    await photo(admin, '2-admin-done');
  });

  await test.step('the open seat page changes by itself', async () => {
    await expect(page.getByRole('alert')).toContainText(
      'The railway has cancelled this train.',
    );
    await expectFits(page);
    await photo(page, '3-seat-page');
  });

  await test.step('the search shows the train in grey', async () => {
    await page.goto(searchUrl);
    await expect(trainCard(page)).toContainText('Cancelled by the railway');
    await expect(
      trainCard(page).getByRole('link', { name: /Choose seats/ }),
    ).toHaveCount(0);
    await expectFits(page);
    await photo(page, '4-search');
  });

  await test.step('the passenger gets everything back', async () => {
    await page.goto(bookingUrl);
    await expect(
      page.getByRole('heading', { name: `on its way: ${price}` }),
    ).toBeVisible();
    await expect(page.getByText(/Reason: Flood near Feni/)).toBeVisible();
    await expectFits(page);
    await photo(page, '5-booking');

    await payRefunds(request, passenger.email);
    await page.reload();
    await expect(
      page.getByRole('heading', { name: `Your refund is paid: ${price}` }),
    ).toBeVisible();
    const { subject } = await readLastMail(request, passenger.email);
    expect(subject).toMatch(/^Your refund is paid/);
  });
});
