const { expect, test } = require('@playwright/test');

const { PASSWORD, createPerson, readCode, register } = require('../helpers');

// One long test on purpose: it is the way of a real new user, from start to end.
test('a new user registers, verifies the email, logs out and logs in', async ({
  page,
  request,
}, testInfo) => {
  const person = createPerson();
  const header = page.getByRole('banner');

  await test.step('register', async () => {
    await page.goto('/');
    await expect(header.getByRole('link', { name: 'Register' })).toBeVisible();
    await register(page, person);
  });

  await test.step('a wrong code does not work, the right one does', async () => {
    await page.getByLabel('Code').fill('000000');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('alert')).toContainText('The code is wrong');
  });

  await test.step('a new code comes in a pop-up, and is also on the page "Emails"', async () => {
    await page.getByRole('button', { name: 'Send a new code' }).click();
    const popup = page.getByRole('dialog', { name: 'Your verification code' });
    const code = await readCode(request, person.email);
    await expect(popup).toContainText(code);
    await page.screenshot({ path: testInfo.outputPath('code-popup.png') });
    await popup.getByRole('button', { name: 'Close' }).click();

    await header.getByRole('link', { name: 'Emails' }).click();
    await page.getByText('Your verification code').first().click();
    await expect(page.getByText(`Your code is ${code}.`)).toBeVisible();
    await header.getByRole('link', { name: 'SMS' }).click();
    await expect(
      page.getByRole('heading', { name: 'SMS messages' }),
    ).toBeVisible();
  });

  await test.step('the code of the pop-up works', async () => {
    await header.getByRole('link', { name: 'Verify email' }).click();
    await page.getByRole('button', { name: 'Send a new code' }).click();
    await page.getByRole('button', { name: 'Use this code' }).click();
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(
      page.getByRole('heading', { name: 'Your email is verified' }),
    ).toBeVisible();
  });

  await test.step('stay logged in after a reload', async () => {
    await page.reload();
    await expect(header).toContainText(person.name);
  });

  await test.step('a normal user cannot open a staff page', async () => {
    await page.goto('/counter');
    await expect(
      page.getByRole('heading', { name: 'No access' }),
    ).toBeVisible();
  });

  await test.step('log out', async () => {
    await header.getByRole('button', { name: 'Log out' }).click();
    await expect(
      header.getByRole('link', { name: 'Log in', exact: true }),
    ).toBeVisible();
    // The cookie is gone too, not only the name on the page.
    await page.reload();
    await expect(
      header.getByRole('link', { name: 'Log in', exact: true }),
    ).toBeVisible();
  });

  await test.step('log in again and come back to the wanted page', async () => {
    await page.goto('/verify-email');
    await page.getByLabel('Mobile number').fill(person.phone);
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('wrong-password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(password).toHaveValue('wrong-password');
    await page.screenshot({ path: testInfo.outputPath('password-shown.png') });
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toContainText('is wrong');

    await password.fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('heading', { name: 'Your email is verified' }),
    ).toBeVisible();
  });
});
