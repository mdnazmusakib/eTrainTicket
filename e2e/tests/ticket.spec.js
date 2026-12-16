const { expect, test } = require('@playwright/test');

const {
  PASSWORD,
  createPerson,
  expectFits,
  holdFirstSeat,
  openSeats,
  readLastMail,
  register,
  registerAndVerify,
} = require('../helpers');

// R11.1, R19, R21.3: from the payment to the person who checks the ticket.
test('a paid ticket: page, email, list, and the check by somebody else', async ({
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
  await openSeats(page, /^First Seat/);
  const label = await holdFirstSeat(page);
  let pnr;

  await test.step('the payment brings the ticket', async () => {
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await page.getByRole('button', { name: /^Pay ৳/ }).click();
    await page.getByRole('link', { name: 'View ticket' }).click();

    await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await expect(
      page.getByText(`******${passenger.nid.slice(-4)}`),
    ).toBeVisible();
    await expect(page.getByText(passenger.nid)).toHaveCount(0);
    pnr = await page.getByText(/^[2-9A-Z]{10}$/).textContent();
    await expectFits(page);
    await photo(page, '1-ticket');
  });

  await test.step('the paper has the ticket, and no buttons', async () => {
    await page.emulateMedia({ media: 'print' });
    // As wide as A4 paper.
    await page.setViewportSize({ width: 794, height: 1000 });
    await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
    await expect(page.getByText(pnr)).toBeVisible();
    await expect(page.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('link')).toHaveCount(0);
    await expect(page.getByText(/Not an official/)).toBeVisible();
    // Printers leave out background colors, so white text would be gone.
    await expect(page.getByText(label, { exact: true })).toHaveCSS(
      'color',
      'rgb(0, 0, 0)',
    );
    await photo(page, '2-paper');
    await page.setViewportSize({ width: 375, height: 800 });
    await page.emulateMedia({ media: 'screen' });
  });

  await test.step('the email has the PNR and a link to the ticket', async () => {
    const { subject, text } = await readLastMail(request, passenger.email);

    expect(subject).toMatch(/^Your ticket: /);
    expect(text).toContain(`PNR: ${pnr}`);
    expect(text).toContain(page.url());
  });

  await test.step('the page "Emails" has the same email, and the next one', async () => {
    await page.getByRole('link', { name: 'Emails' }).click();
    await expect(
      page.getByRole('region', { name: 'Not sent yet' }),
    ).toContainText('How was your journey?');
    const sent = page.getByRole('region', { name: 'Sent', exact: true });
    await expect(sent.getByRole('listitem')).toHaveCount(2);
    await expect(sent).toContainText('****** (only in your mailbox)');
    await expect(sent.getByText(`PNR: ${pnr}`)).toBeHidden();

    await sent.getByText(/^Your ticket: /).click();

    await expect(sent.getByText(`PNR: ${pnr}`)).toBeVisible();
    await expectFits(page);
    await photo(page, '2b-emails');
    await sent.getByRole('link', { name: /\/ticket$/ }).click();
    await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  });

  await test.step('my bookings has it under "Upcoming"', async () => {
    await page.getByRole('link', { name: 'My bookings' }).first().click();

    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem')).toContainText(pnr);
    await expectFits(page);
    await photo(page, '3-my-bookings');
  });

  const context = await browser.newContext({
    viewport: { width: 375, height: 800 },
  });
  const other = await context.newPage();

  await test.step('after a scan, a guest logs in and sees the result at once', async () => {
    const checker = createPerson();
    await register(other, checker);
    await other.getByRole('button', { name: 'Log out' }).click();
    await expect(other.getByRole('link', { name: 'Register' })).toBeVisible();

    // The address inside of the QR code.
    await other.goto(`/verify-ticket?pnr=${pnr}`);
    await expect(other.getByRole('heading', { name: 'Log in' })).toBeVisible();
    await other.getByLabel('Mobile number').fill(checker.phone);
    await other.getByLabel('Password').fill(PASSWORD);
    await other.getByRole('button', { name: 'Log in' }).click();

    await expect(
      other.getByRole('heading', { name: 'This ticket is real' }),
    ).toBeVisible();
    await expect(other.getByLabel('PNR')).toHaveValue(pnr);
    await expect(other.getByText(label, { exact: true })).toBeVisible();
    await expect(
      other.getByText(`*******${passenger.phone.slice(-4)}`),
    ).toBeVisible();
    await expectFits(other);
    await photo(other, '4-real');
  });

  await test.step('a PNR that nobody has bought is fake', async () => {
    // One changed sign is enough.
    const fake = `${pnr.slice(0, 9)}${pnr.endsWith('A') ? 'B' : 'A'}`;
    await other.getByLabel('PNR').fill(fake.toLowerCase());
    await other.getByRole('button', { name: 'Verify ticket' }).click();

    await expect(
      other.getByRole('heading', { name: 'This ticket is fake' }),
    ).toBeVisible();
    await expect(other.getByText('Passenger', { exact: true })).toHaveCount(0);
    await photo(other, '5-fake');
  });

  await context.close();
});
