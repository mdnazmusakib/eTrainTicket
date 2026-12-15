const { expect, test } = require('@playwright/test');

const { getSeat, openSeats, registerAndVerify } = require('../helpers');

/** The number of a "<n> free" class button. */
async function readFreeSeats(page, className) {
  const text = await page
    .getByRole('list', { name: 'Class' })
    .getByRole('button', { name: className })
    .textContent();

  return Number(text.match(/(\d+) free/)[1]);
}

// R13 and R16.6: only two real browsers show that one user sees the other.
test('two users: live colours, the pop-up, the payment time, and release', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  const other = await (await browser.newContext()).newPage();
  await registerAndVerify(page, request);
  await registerAndVerify(other, request);
  await openSeats(page, /^Shovan ৳/);
  await openSeats(other, /^Shovan ৳/);
  const freeBefore = await readFreeSeats(other, /^Shovan ৳/);

  await test.step('both choose KA-7, and the first one holds it', async () => {
    await getSeat(page, 'KA-7', 'Available').click();
    await getSeat(other, 'KA-7', 'Available').click();
    await getSeat(other, 'KA-8', 'Available').click();

    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('timer')).toHaveText(/^(8:00|7:\d\d)$/);
  });

  await test.step('the other one gets the pop-up, without a reload', async () => {
    const popup = other.getByRole('dialog');
    // BR-29: our target is 2 seconds. A slow PC gets some more.
    await expect(popup).toContainText('KA-7');
    await popup.getByRole('button', { name: 'Select seats again' }).click();

    await expect(getSeat(other, 'KA-7', 'In progress')).toBeDisabled();
    await expect(getSeat(other, 'KA-8', 'Selected')).toBeVisible();
    expect(await readFreeSeats(other, /^Shovan ৳/)).toBe(freeBefore - 1);
  });

  await test.step('the price is the same on every page (R9.5)', async () => {
    const fare = await page
      .getByText('Total')
      .locator('..')
      .getByText('৳')
      .textContent();
    await expect(
      other.getByRole('button', { name: /^Shovan ৳/ }),
    ).toContainText(fare);
  });

  await test.step('the payment adds 2 minutes, also after a reload', async () => {
    const readSeconds = async () => {
      const text = await page.getByRole('timer').textContent();
      const [minutes, seconds] = text.split(':').map(Number);
      return minutes * 60 + seconds;
    };
    /** The time goes on during the test, so some seconds less are fine. */
    const expectAbout = async (seconds) => {
      const left = await readSeconds();
      expect(left).toBeLessThanOrEqual(seconds);
      expect(left).toBeGreaterThan(seconds - 30);
    };
    const before = await readSeconds();
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    // The payment page closes 1 minute earlier than the seats are free again.
    await expect(page.getByText('TEST PAGE: no real money')).toBeVisible();
    await expectAbout(before + 60);
    const goOn = page.getByRole('button', { name: 'Continue to payment' });
    await page.goBack();
    await expect(goOn).toBeVisible();
    await expectAbout(before + 120);
    await page.reload();
    await expect(goOn).toBeVisible();
    await expectAbout(before + 120);
  });

  await test.step('a released seat is free for the other one at once', async () => {
    await page.getByRole('button', { name: 'Release seats' }).click();
    await expect(page.getByRole('heading', { name: 'Released' })).toBeVisible();

    await expect(getSeat(other, 'KA-7', 'Available')).toBeEnabled();
  });

  await test.step('after a lost connection, the page is right again', async () => {
    await other.context().setOffline(true);
    await expect(other.getByText('No live updates right now')).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole('link', { name: 'Choose seats again' }).click();
    await getSeat(page, 'KA-7', 'Available').click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('timer')).toBeVisible();

    await other.context().setOffline(false);

    await expect(getSeat(other, 'KA-7', 'In progress')).toBeVisible({
      timeout: 20_000,
    });
    await expect(other.getByText('No live updates right now')).toBeHidden();
  });

  await test.step('my bookings has the hold as a message, and not the released one', async () => {
    await page.getByRole('link', { name: 'My bookings' }).first().click();
    await expect(
      page.getByRole('heading', { name: 'Complete your payment' }),
    ).toHaveCount(1);
    await expect(page.getByRole('timer')).toHaveText(/^\d:\d\d$/);
    await expect(page.getByText('Released')).toHaveCount(0);
    await expect(page.getByText(/still book 3 seats today/)).toBeVisible();
  });

  await other.context().close();
});

test('choosing seats works on a phone, with the biggest coach', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await registerAndVerify(page, request);
  // 5 seats in a row: the widest coach.
  await openSeats(page, /^Shovan Chair/);

  const coach = page.getByRole('group', { name: /^Seats of coach/ });
  const box = await coach.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  // Nothing else makes the page wider than the phone.
  expect(
    await page.evaluate('document.documentElement.scrollWidth'),
  ).toBeLessThanOrEqual(375);

  // The last seat: the bar at the bottom must not cover it.
  await coach
    .getByRole('button', { name: /Available$/ })
    .last()
    .click();
  await expect(page.getByText('1 seat selected')).toBeInViewport();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
});
