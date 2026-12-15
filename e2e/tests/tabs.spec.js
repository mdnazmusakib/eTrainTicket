const { expect, test } = require('@playwright/test');

const { createPerson, logIn, register } = require('../helpers');

// Two pages of one context are two tabs of one browser: they share the cookies.
test('login and logout reach the other tab without a reload', async ({
  page: firstTab,
  context,
}) => {
  const person = createPerson();
  await register(firstTab, person);
  const secondTab = await context.newPage();
  await secondTab.goto('/profile');
  const profile = secondTab.getByRole('heading', { name: 'Your profile' });
  await expect(profile).toBeVisible();

  await test.step('logout', async () => {
    await firstTab.getByRole('button', { name: 'Log out' }).click();

    await expect(
      secondTab.getByRole('heading', { name: 'Log in' }),
    ).toBeVisible();
    await expect(secondTab.getByText(person.name)).toHaveCount(0);
  });

  await test.step('login', async () => {
    await logIn(firstTab, person);

    // The second tab also goes back to the page where it was.
    await expect(profile).toBeVisible();
  });
});

test('a logout in one browser does not log out another device', async ({
  page: phone,
  browser,
}) => {
  const person = createPerson();
  await register(phone, person);
  const laptop = await (await browser.newContext()).newPage();
  await logIn(laptop, person);

  await phone.getByRole('button', { name: 'Log out' }).click();
  await expect(
    phone.getByRole('link', { name: 'Log in', exact: true }),
  ).toBeVisible();

  await laptop.reload();
  await expect(laptop.getByText(person.name)).toBeVisible();
});
