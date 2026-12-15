const { expect, test } = require('@playwright/test');

const { openSeats, registerAndVerify } = require('../helpers');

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

// R10.7, R16.6: the whole way of the money, as a user on a phone sees it.
test('a payment fails, the next one works, and the seat is sold', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const photo = (name) =>
    page.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  await page.setViewportSize({ width: 375, height: 800 });
  await registerAndVerify(page, request);
  // Another class than the other tests: they count free seats at the same time.
  await openSeats(page, /^Snigdha/);
  await holdFirstSeat(page);
  const total = await page
    .getByText('Total', { exact: true })
    .locator('..')
    .getByText('৳')
    .textContent();
  await expectFits(page);
  await expect(page.getByRole('radio', { name: /Test page/ })).toBeChecked();
  await photo('1-hold');

  await test.step('the payment fails, and the seat is still held', async () => {
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await expect(page.getByText('TEST PAGE: no real money')).toBeVisible();
    // R9.5: the same price as in the booking.
    await expect(
      page.getByRole('button', { name: `Pay ${total}` }),
    ).toBeVisible();
    await expectFits(page);
    await photo('2-test-page');
    await page.getByRole('button', { name: 'Let the payment fail' }).click();

    await expect(
      page.getByRole('heading', { name: 'The payment did not work' }),
    ).toBeVisible();
    await expect(page.getByRole('timer')).toHaveText(/^\d:\d\d$/);
    await photo('3-failed');
  });

  await test.step('a late confirmation shows "we are confirming"', async () => {
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('button', { name: /2 minutes later/ }).click();

    await expect(
      page.getByRole('heading', { name: /We're confirming your payment/ }),
    ).toBeVisible();
    await photo('4-confirming');
  });

  await test.step('another booking is paid at once', async () => {
    await page.goBack();
    await openSeats(page, /^Snigdha/);
    const label = await holdFirstSeat(page);
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await page.getByRole('button', { name: /^Pay ৳/ }).click();

    await expect(
      page.getByRole('heading', { name: 'Your seats are booked' }),
    ).toBeVisible();
    await expect(page.getByText(/Booking number: \d+/)).toBeVisible();
    await expectFits(page);
    await photo('5-paid');

    await openSeats(page, /^Snigdha/);
    await expect(
      page.getByRole('button', { name: `${label}, Booked`, exact: true }),
    ).toBeDisabled();
  });
});
