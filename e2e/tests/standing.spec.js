const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  createPerson,
  expectFits,
  getDay,
  logIn,
  registerAndVerify,
} = require('../helpers');

// R8.4, R12, R1.9: one standing ticket for each person, online or at the counter.
test('a passenger buys a standing ticket, and the counter refuses a second one', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const phone = { viewport: { width: 375, height: 800 } };
  const photo = (target, name) =>
    target.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  /** From the search to the page of the standing ticket. */
  const openStanding = async (target, area, price) => {
    await target.goto(
      `${area}/search?from=CGP&to=DAC&date=${getDay(1)}&class=SHOVAN`,
    );
    const link = target
      .getByRole('listitem')
      .filter({ hasText: '(703)' })
      .getByRole('link', { name: /^Standing ticket/ });
    await expect(link).toContainText(price);
    await expectFits(target);
    await photo(target, `${area.slice(1) || 'online'}-1-search`);
    await link.click();
  };

  await page.setViewportSize(phone.viewport);
  const passenger = await registerAndVerify(page, request);

  await test.step('the page says that there is no seat', async () => {
    await openStanding(page, '', '৳140');
    await expect(
      page.getByRole('heading', { name: 'You have no seat with this ticket' }),
    ).toBeVisible();
    await expectFits(page);
    await photo(page, 'online-2-offer');
    await page.getByRole('button', { name: 'Continue' }).click();
  });

  let pnr;
  await test.step('hold, payment, and a ticket with a coach', async () => {
    await expect(
      page.getByRole('heading', {
        name: 'Your standing place is held for you',
      }),
    ).toBeVisible();
    await expect(page.getByText('Fare for 1 standing ticket')).toBeVisible();
    await expectFits(page);
    await photo(page, 'online-3-hold');
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await page.getByRole('button', { name: /^Pay ৳140/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Your standing ticket is booked' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'View ticket' }).click();
    await expect(page.getByText(/^Standing, coach /)).toBeVisible();
    pnr = await page.getByText(/^[2-9A-HJ-NP-Z]{10}$/).textContent();
    await expectFits(page);
    await photo(page, 'online-4-ticket');
  });

  const counter = await (await browser.newContext(phone)).newPage();
  await test.step('somebody works at the counter', async () => {
    const staff = await registerAndVerify(counter, request);
    const admin = await (await browser.newContext(phone)).newPage();
    await logIn(admin, ADMIN);
    await admin.goto('/admin');
    await admin.getByLabel('Mobile number').fill(staff.phone);
    await admin.getByRole('button', { name: 'Find user' }).click();
    await admin.getByLabel('New role').selectOption('COUNTER_STAFF');
    await admin.getByRole('button', { name: 'Save role' }).click();
    await expect(admin.getByText('The role is saved.')).toBeVisible();
    // A new role ends the old login.
    await counter.context().clearCookies();
    await logIn(counter, staff);
  });

  await test.step('the same NID gets no second one, another person does', async () => {
    await openStanding(counter, '/counter', '৳120');
    await counter.getByLabel('Full name').fill('Salma Khatun');
    await counter.getByLabel('Mobile number').fill(createPerson().phone);
    await counter.getByLabel('NID number').fill(passenger.nid);
    const sell = counter.getByRole('button', {
      name: '৳120 received: sell 1 standing ticket',
    });
    await sell.click();
    await expect(counter.getByRole('alert')).toContainText(
      'This NID already has a standing ticket for this train.',
    );
    await expectFits(counter);
    await photo(counter, 'counter-2-refused');

    await counter.getByLabel('NID number').fill(createPerson().nid);
    await sell.click();
    await expect(counter.getByText(/^Standing, coach /)).toBeVisible();
    await expectFits(counter);
    await photo(counter, 'counter-3-ticket');
  });

  await test.step('everybody can check the ticket', async () => {
    await counter.goto(`/verify-ticket?pnr=${pnr}`);
    await expect(counter.getByText('This ticket is real')).toBeVisible();
    await expect(counter.getByText(/^Standing, coach /)).toBeVisible();
    await expectFits(counter);
    await photo(counter, 'counter-4-check');
  });
});
