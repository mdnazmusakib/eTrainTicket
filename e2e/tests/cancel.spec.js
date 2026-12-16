const { expect, test } = require('@playwright/test');

const {
  expectFits,
  getSeat,
  holdFirstSeat,
  openSeats,
  payRefunds,
  readLastMail,
  registerAndVerify,
} = require('../helpers');

// R21.4, R22.7, R22.12: from the paid ticket to the money, and the next buyer.
test('a passenger cancels a ticket, gets the money, and the seat is free again', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const photo = (name) =>
    page.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  await page.setViewportSize({ width: 375, height: 800 });
  const passenger = await registerAndVerify(page, request);
  // Another class than the other tests: they count free seats at the same time.
  await openSeats(page, /^AC Seat/);
  const seat = await holdFirstSeat(page);
  await page.getByRole('button', { name: 'Proceed to payment' }).click();
  await page.getByRole('button', { name: /^Pay ৳/ }).click();
  await expect(page.getByRole('link', { name: 'View ticket' })).toBeVisible();

  const context = await browser.newContext();
  const other = await context.newPage();
  await registerAndVerify(other, request);
  await openSeats(other, /^AC Seat/);
  await expect(getSeat(other, seat, 'Booked')).toBeVisible();

  let refund;
  await test.step('my bookings leads to the amount and the rules', async () => {
    await page.getByRole('link', { name: 'My bookings' }).first().click();
    await expect(
      page.getByRole('link', { name: 'Cancel ticket' }),
    ).toBeVisible();
    await photo('0-my-bookings');
    await page.getByRole('link', { name: 'Cancel ticket' }).click();

    await expect(
      page.getByRole('heading', { name: 'Cancel ticket' }),
    ).toBeFocused();
    await expect(page.getByRole('row', { name: /\(now\)/ })).toHaveCount(1);
    refund = await page
      .getByText('You get back', { exact: true })
      .locator('xpath=following-sibling::dd')
      .textContent();
    await expectFits(page);
    await photo('1-amount');
  });

  await test.step('a wrong code cancels nothing', async () => {
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByLabel('Code').fill('000000');
    await page.getByRole('button', { name: 'Cancel my ticket' }).click();

    await expect(page.getByRole('alert')).toBeVisible();
    await expect(getSeat(other, seat, 'Booked')).toBeVisible();
    await expectFits(page);
    await photo('2-wrong-code');
  });

  await test.step('the code from the SMS cancels the ticket', async () => {
    const [sms] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: /read your SMS/ }).click(),
    ]);
    const message = sms.getByRole('listitem').filter({ hasText: 'CANCEL' });
    await expect(message).toContainText(seat);
    const text = await message.textContent();
    await sms.close();
    await page.getByLabel('Code').fill(text.match(/\b\d{6}\b/)[0]);
    await page.getByRole('button', { name: 'Cancel my ticket' }).click();

    await expect(
      page.getByRole('heading', { name: `on its way: ${refund}` }),
    ).toBeVisible();
    await expectFits(page);
    await photo('3-cancelled');
    const { subject } = await readLastMail(request, passenger.email);
    expect(subject).toMatch(/^Your ticket is cancelled: .*\(741\)$/);
  });

  await test.step('somebody else sees the free seat at once', async () => {
    await expect(getSeat(other, seat, 'Available')).toBeVisible();
  });

  await test.step('the money arrives, and an email comes', async () => {
    await payRefunds(request, passenger.email);
    await page.reload();

    await expect(
      page.getByRole('heading', { name: `Your refund is paid: ${refund}` }),
    ).toBeVisible();
    const { subject } = await readLastMail(request, passenger.email);
    expect(subject).toBe(`Your refund is paid: ${refund.replace('৳', 'BDT ')}`);
    await page.getByRole('link', { name: 'My bookings' }).first().click();
    await expect(
      page.getByText(/^Cancelled\. Your refund is paid/),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cancel ticket' })).toHaveCount(
      0,
    );
    await photo('4-paid');
  });

  await context.close();
});
