const { expect, test } = require('@playwright/test');

const PASSWORD = 'river-boat-42';

/** Every run needs new values, because each of them may be used only once. */
function createPerson() {
  const digits = String(Date.now()).slice(-8);

  return {
    name: 'Rahim Uddin',
    email: `rahim${digits}@example.com`,
    phone: `017${digits}`,
    nid: `12${digits}`,
  };
}

/** Reads the newest code from the fake mailbox of backend/tests/helpers/e2eServer.js. */
async function readCode(request, email) {
  const response = await request.get('http://127.0.0.1:3100/test/last-mail', {
    params: { to: email },
  });
  const { text } = await response.json();

  return text.match(/\d{6}/)[0];
}

// One long test on purpose: it is the way of a real new user, from start to end.
test('a new user registers, verifies the email, logs out and logs in', async ({
  page,
  request,
}) => {
  const person = createPerson();
  const header = page.getByRole('banner');

  await test.step('register', async () => {
    await page.goto('/');
    await header.getByRole('link', { name: 'Register' }).click();
    await page.getByLabel('Full name').fill(person.name);
    await page.getByLabel('Email').fill(person.email);
    await page.getByLabel('Mobile number').fill(person.phone);
    await page.getByLabel('NID number').fill(person.nid);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(
      page.getByRole('heading', { name: 'Verify your email' }),
    ).toBeVisible();
  });

  await test.step('verify the email', async () => {
    const code = await readCode(request, person.email);
    const wrongCode = code === '000000' ? '000001' : '000000';
    await page.getByLabel('Code').fill(wrongCode);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('alert')).toContainText('The code is wrong');

    await page.getByLabel('Code').fill(code);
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
    await expect(header.getByRole('link', { name: 'Log in' })).toBeVisible();
    // The cookie is gone too, not only the name on the page.
    await page.reload();
    await expect(header.getByRole('link', { name: 'Log in' })).toBeVisible();
  });

  await test.step('log in again and come back to the wanted page', async () => {
    await page.goto('/verify-email');
    await page.getByLabel('Mobile number').fill(person.phone);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toContainText('is wrong');

    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('heading', { name: 'Your email is verified' }),
    ).toBeVisible();
  });
});
