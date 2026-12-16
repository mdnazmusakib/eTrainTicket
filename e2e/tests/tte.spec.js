const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  expectFits,
  getDay,
  logIn,
  readLastMail,
  registerAndVerify,
  startTrain,
} = require('../helpers');

// R1.10 to R1.12, R8.5, R8.6: the timetable says where the train is. One standing
// passenger pays online, and the other one shows the NID and pays the TTE.
test('two standing passengers get a seat on the train: one online, one in cash', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  const phone = { viewport: { width: 375, height: 800 } };
  const openPhone = async () => (await browser.newContext(phone)).newPage();
  const photo = async (target, name) => {
    await expectFits(target);
    await target.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
    });
  };

  async function buyStanding(target) {
    const person = await registerAndVerify(target, request);
    await target.goto(`/search?from=CGP&to=DAC&date=${getDay(1)}&class=SHOVAN`);
    await target
      .getByRole('listitem')
      .filter({ hasText: '(703)' })
      .getByRole('link', { name: /^Standing ticket/ })
      .click();
    await target.getByRole('button', { name: 'Continue' }).click();
    await target.getByRole('button', { name: 'Proceed to payment' }).click();
    await target.getByRole('button', { name: /^Pay ৳140/ }).click();
    await expect(
      target.getByRole('heading', { name: 'Your standing ticket is booked' }),
    ).toBeVisible();

    return person;
  }

  await page.setViewportSize(phone.viewport);
  const online = await buyStanding(page);
  const cash = await buyStanding(await openPhone());
  await startTrain(request, [online, cash]);

  const tte = await openPhone();
  await test.step('somebody works as a TTE', async () => {
    const person = await registerAndVerify(tte, request);
    const admin = await openPhone();
    await logIn(admin, ADMIN);
    await admin.goto('/admin');
    await admin.getByLabel('Mobile number').fill(person.phone);
    await admin.getByRole('button', { name: 'Find user' }).click();
    await admin.getByLabel('New role').selectOption('TTE');
    await admin.getByRole('button', { name: 'Save role' }).click();
    await expect(admin.getByText('The role is saved.')).toBeVisible();
    // A new role ends the old login.
    await tte.context().clearCookies();
    await logIn(tte, person);
    await tte.goto('/tte');
    await expect(
      tte.getByRole('heading', { name: 'TTE portal' }),
    ).toBeVisible();
    await photo(tte, 'tte-1-trains');
  });

  await test.step('the TTE sees where the train is, without a button', async () => {
    await tte.getByRole('link', { name: /Running Express/ }).click();
    await expect(
      tte.getByText('Current stop: Chattogram. Next stop: Feni'),
    ).toBeVisible();
    await expect(
      tte.getByRole('button', { name: 'Find a free seat' }),
    ).toHaveCount(2);
    await photo(tte, 'tte-2-train');
  });

  await test.step('the first passenger looks in "My bookings" and pays online', async () => {
    await page.goto('/bookings');
    await page.getByRole('link', { name: 'Look for a free seat' }).click();
    await expect(page.getByText(/^From Feni to Dhaka, for ৳50/)).toBeVisible();
    await photo(page, 'online-1-offer');
    await page.getByRole('button', { name: 'Take this seat for ৳50' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await photo(page, 'online-2-hold');
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await page.getByRole('button', { name: /^Pay ৳50/ }).click();
    await expect(
      page.getByRole('heading', { name: 'You have a seat now: KA-1' }),
    ).toBeVisible();
    await photo(page, 'online-3-done');
    const { subject } = await readLastMail(request, online.email);
    expect(subject).toBe('You have a seat now: Running Express (899)');
    await page.getByRole('link', { name: 'View ticket' }).click();
    await expect(page.getByText('৳190')).toBeVisible();
    await photo(page, 'online-4-ticket');
  });

  await test.step('the second one shows the NID, and pays the TTE', async () => {
    await tte.getByLabel('PNR or NID number').fill(cash.nid);
    await tte.getByRole('button', { name: 'Find ticket' }).click();
    const found = tte.getByRole('status').filter({ hasText: 'Valid on the' });
    await found.getByRole('button', { name: 'Find a free seat' }).click();
    // Seat 1 is gone.
    await found.getByLabel('Free seat').selectOption('KA-3');
    await photo(tte, 'tte-3-seat');
    await found.getByRole('button', { name: 'Give seat KA-3 for ৳50' }).click();
    await found.getByRole('button', { name: 'Yes, I have ৳50' }).click();
    await expect(
      tte.getByText('Rahim Uddin has seat KA-3 now. You took ৳50.'),
    ).toBeVisible();
    await expect(
      tte.getByText('Nobody is standing on the train right now.'),
    ).toBeVisible();
    await tte.getByLabel('Coach').selectOption({ label: 'KA, Shovan' });
    await expect(
      tte
        .getByRole('list', { name: 'Seats of coach KA' })
        .getByText('Free from Feni'),
    ).not.toHaveCount(0);
    await photo(tte, 'tte-4-coach');

    await tte.getByRole('link', { name: "Today's cash" }).click();
    await expect(tte.getByText('Seat KA-3')).toBeVisible();
    await photo(tte, 'tte-5-cash');
  });
});
