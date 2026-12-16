const { expect, test } = require('@playwright/test');

const {
  ADMIN,
  PASSWORD,
  createPerson,
  logIn,
  readCode,
  register,
  verifyEmail,
} = require('../helpers');

test('a user changes the name, phone, email and password', async ({
  page,
  context,
  request,
}) => {
  const person = createPerson();
  const changed = createPerson();
  const newPassword = 'green-field-77';
  await register(page, person);
  await page.goto('/profile');
  const section = (name) => page.getByRole('region', { name });

  await test.step('name', async () => {
    await page.getByLabel('Full name').fill('রহিম উদ্দিন');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByRole('banner')).toContainText('রহিম উদ্দিন');
  });

  await test.step('phone, with the code from the simulated SMS', async () => {
    const box = section('Mobile number');
    await box.getByLabel('New mobile number').fill(changed.phone);
    await box.getByLabel('Current password', { exact: true }).fill(PASSWORD);
    await box.getByRole('button', { name: 'Send code' }).click();

    const newTab = context.waitForEvent('page');
    await box.getByRole('link', { name: 'SMS messages' }).click();
    const smsTab = await newTab;
    const message = await smsTab.getByText(/your code is/).textContent();
    await smsTab.close();

    await box.getByLabel('Code').fill(message.match(/\d{6}/)[0]);
    await box.getByRole('button', { name: 'Confirm' }).click();
    await expect(box.getByText(changed.phone)).toBeVisible();
  });

  await test.step('email, with the code from the new address', async () => {
    const box = section('Email');
    await box.getByLabel('New email').fill(changed.email);
    await box.getByLabel('Current password', { exact: true }).fill(PASSWORD);
    await box.getByRole('button', { name: 'Send code' }).click();
    await expect(box.getByLabel('Code')).toBeVisible();

    const code = await readCode(request, changed.email);
    await box.getByLabel('Code').fill(code);
    await box.getByRole('button', { name: 'Confirm' }).click();
    await expect(box.getByText(changed.email)).toBeVisible();
  });

  await test.step('password', async () => {
    const box = section('Password');
    await box.getByLabel('Current password', { exact: true }).fill(PASSWORD);
    await box.getByLabel('New password', { exact: true }).fill(newPassword);
    await box.getByRole('button', { name: 'Change password' }).click();
    await expect(box.getByRole('status')).toContainText('is changed');
  });

  await test.step('log in with the new phone and the new password', async () => {
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(
      page.getByRole('link', { name: 'Log in', exact: true }),
    ).toBeVisible();
    await logIn(page, { phone: changed.phone, password: newPassword });
  });
});

test('the admin makes a user a TTE, and the user gets the TTE page', async ({
  page,
  browser,
  request,
}) => {
  const person = createPerson();
  await register(page, person);
  await verifyEmail(page, request, person.email);
  const adminPage = await (await browser.newContext()).newPage();
  await logIn(adminPage, ADMIN);

  await adminPage.getByRole('link', { name: 'User roles' }).click();
  await adminPage.getByLabel('Mobile number').fill(person.phone);
  await adminPage.getByRole('button', { name: 'Find user' }).click();
  await adminPage.getByLabel('New role').selectOption('TTE');
  await adminPage.getByRole('button', { name: 'Save role' }).click();
  await expect(adminPage.getByText('The role is saved.')).toBeVisible();

  await page.reload();
  await page.getByRole('link', { name: 'TTE portal' }).click();
  await expect(page.getByRole('heading', { name: 'TTE portal' })).toBeVisible();
});
