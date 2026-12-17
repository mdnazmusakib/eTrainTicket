const { expect, test } = require('@playwright/test');

// These tests use the real frontend and the real backend. Nothing is faked.
test.describe('Home page', () => {
  test('shows that the backend is online', async ({ page }) => {
    // Act
    await page.goto('/');

    // Assert: Playwright waits a few seconds for the text, because the check takes time.
    await expect(page.getByRole('status')).toHaveText('Backend: online');
  });

  // Only a real browser has a tab title and a real focus.
  test('a click on a link changes the tab title and moves the focus', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Train tickets, made simple - eTrainTicket');

    await page.getByRole('link', { name: 'Train information' }).click();

    await expect(page).toHaveTitle('Train information - eTrainTicket');
    await expect(
      page.getByRole('heading', { name: 'Train information' }),
    ).toBeFocused();
  });

  test('shows "Page not found" for an unknown URL, and the link leads home', async ({
    page,
  }) => {
    // Arrange
    await page.goto('/does-not-exist');
    await expect(
      page.getByRole('heading', { name: 'Page not found' }),
    ).toBeVisible();

    // Act
    await page.getByRole('link', { name: 'Back to the home page' }).click();

    // Assert
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('status')).toBeVisible();
  });
});
