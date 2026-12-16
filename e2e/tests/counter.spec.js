const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  createPerson,
  expectFits,
  getDay,
  logIn,
  registerAndVerify,
} = require('../helpers');

// R1.8, R1.9, R22.8: a sale at the counter, the shared limit, and the refund.
test('the counter sells for cash, the website counts the tickets, and the counter pays back', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const search = `from=CGP&to=DAC&date=${getDay(1)}&class=SHOVAN`;
  const phone = { viewport: { width: 375, height: 800 } };
  const photo = (name) =>
    page.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  await page.setViewportSize(phone.viewport);

  const staff = await registerAndVerify(page, request);
  await test.step('the admin gives the role, and sees only a part of the email', async () => {
    const admin = await (await browser.newContext(phone)).newPage();
    await logIn(admin, ADMIN);
    await admin.goto('/admin');
    await admin.getByLabel('Mobile number').fill(staff.phone);
    await admin.getByRole('button', { name: 'Find user' }).click();
    await expect(admin.getByText('r***@example.com')).toBeVisible();
    await admin.getByLabel('New role').selectOption('COUNTER_STAFF');
    await admin.getByRole('button', { name: 'Save role' }).click();
    await expect(admin.getByText('The role is saved.')).toBeVisible();
  });

  // This customer has an account too.
  const customerPage = await (await browser.newContext(phone)).newPage();
  const customer = await registerAndVerify(customerPage, request);

  await test.step('the staff searches and chooses 4 seats', async () => {
    // A new role ends the old login.
    await page.context().clearCookies();
    await logIn(page, staff);
    await page.goto('/counter');
    await page.getByLabel('From').fill('Chattogram');
    await page.getByLabel('To').fill('Dhaka');
    await page.getByLabel('Date').fill(getDay(1));
    await page.getByLabel('Class').selectOption('SHOVAN');
    await expectFits(page);
    await photo('1-search');
    await page.getByRole('button', { name: 'Search trains' }).click();
    await page
      .getByRole('listitem')
      .filter({ hasText: '(703)' })
      .getByRole('link', { name: /^Shovan ৳383/ })
      .click();

    for (let seat = 0; seat < 4; seat += 1) {
      await page
        .getByRole('group', { name: /^Seats of coach/ })
        .getByRole('button', { name: /Available$/ })
        .last()
        .click();
      await expect(
        page.getByRole('button', {
          name: new RegExp(`received: sell ${seat + 1} seat`),
        }),
      ).toBeVisible();
    }
  });

  let pnr;
  await test.step('one click sells them, and the ticket can be printed', async () => {
    await page.getByLabel('Full name').fill('Salma Khatun');
    await page.getByLabel('Mobile number').fill(createPerson().phone);
    await page.getByLabel('NID number').fill(customer.nid);
    await expectFits(page);
    await photo('2-customer');
    await page
      .getByRole('button', { name: '৳1,532 received: sell 4 seats' })
      .click();

    await expect(
      page.getByRole('button', { name: 'Print or save as PDF' }),
    ).toBeVisible();
    pnr = await page.getByText(/^[2-9A-HJ-NP-Z]{10}$/).textContent();
    await expectFits(page);
    await photo('3-ticket');
  });

  await test.step('the same NID gets nothing online today', async () => {
    await customerPage.goto('/bookings');
    await expect(customerPage.getByText(pnr)).toHaveCount(0);
    await customerPage.goto(`/search?${search}`);
    await customerPage
      .getByRole('listitem')
      .filter({ hasText: '(703)' })
      .getByRole('link', { name: /^Shovan ৳403/ })
      .click();
    await expect(
      customerPage.getByText(/You have 4 tickets today/),
    ).toBeVisible();
    // But everybody can check the ticket.
    await customerPage.goto(`/verify-ticket?pnr=${pnr}`);
    await expect(customerPage.getByText('Salma Khatun')).toBeVisible();
  });

  await test.step('the counter pays the ticket back', async () => {
    await page.goto('/counter/refunds');
    await page.getByLabel('PNR').fill(pnr.toLowerCase());
    await page.getByLabel('NID number').fill(customer.nid);
    await page.getByRole('button', { name: 'Find ticket' }).click();
    await expect(page.getByText('Cash to give back')).toBeVisible();
    await expectFits(page);
    await photo('4-refund');
    await page
      .getByRole('button', { name: /^Cancel the ticket and pay/ })
      .click();
    await expect(page.getByText(/was paid back in cash/)).toBeVisible();

    await page.goto('/counter/sales');
    await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
    await expect(page.getByText(pnr)).toHaveCount(2);
    await expectFits(page);
    await photo('5-today');
  });
});
