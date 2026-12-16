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

// R1.10 to R1.12, R8.5, R8.6: the TTE presses "left", a message goes out, one
// passenger pays online, and the other one pays the TTE.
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
  const tripId = await startTrain(request, [online, cash]);

  const tte = await openPhone();
  const giveSeatTo = ({ nid }) =>
    tte
      .getByRole('listitem')
      .filter({ hasText: `******${nid.slice(-4)}` })
      .getByRole('button', { name: /^Give seat .* for ৳50$/ });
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

  await test.step('the train leaves, after a question', async () => {
    await tte.goto(`/tte/trips/${tripId}`);
    await tte
      .getByRole('button', { name: 'The train has left Chattogram' })
      .click();
    await photo(tte, 'tte-2-question');
    await tte.getByRole('button', { name: 'Yes, it has left' }).click();
    await expect(tte.getByText('Last station: Chattogram')).toBeVisible();
    await expect(giveSeatTo(online)).toBeVisible();
    await expect(giveSeatTo(cash)).toBeVisible();
    await photo(tte, 'tte-3-standing');
  });

  await test.step('the first passenger follows the link and pays online', async () => {
    const { text } = await readLastMail(request, online.email);
    await page.goto(new URL(text.match(/http\S+upgrade/)[0]).pathname);
    await photo(page, 'online-1-offer');
    await page.getByRole('button', { name: 'Take this seat for ৳50' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await photo(page, 'online-2-hold');
    await page.getByRole('button', { name: 'Proceed to payment' }).click();
    await page.getByRole('button', { name: /^Pay ৳50/ }).click();
    await expect(
      page.getByRole('heading', { name: /^You have a seat now: / }),
    ).toBeVisible();
    await photo(page, 'online-3-done');
    await page.getByRole('link', { name: 'View ticket' }).click();
    await expect(page.getByText('৳190')).toBeVisible();
    await photo(page, 'online-4-ticket');
  });

  await test.step('the second one pays the TTE', async () => {
    await tte.reload();
    await expect(giveSeatTo(cash)).toBeVisible();
    await expect(giveSeatTo(online)).toHaveCount(0);
    await giveSeatTo(cash).click();
    await tte.getByRole('button', { name: 'Yes, I have ৳50' }).click();
    await expect(tte.getByText(/You took ৳50\.$/)).toBeVisible();
    await expect(giveSeatTo(cash)).toHaveCount(0);
    // The passenger has got seat 1 in their own coach, for example KHA-1.
    const coach = (await tte.getByText(/You took ৳50\.$/).textContent()).match(
      /seat (\w+)-/,
    )[1];
    await tte.getByLabel('Coach').selectOption({ label: `${coach}, Shovan` });
    await expect(
      tte
        .getByRole('list', { name: `Seats of coach ${coach}` })
        .getByText(`NID ******${cash.nid.slice(-4)}`),
    ).toBeVisible();
    await photo(tte, 'tte-4-coach');

    await tte.getByRole('link', { name: "Today's cash" }).click();
    await expect(tte.getByText(/^Seat /)).toHaveCount(1);
    await photo(tte, 'tte-5-cash');
  });
});
