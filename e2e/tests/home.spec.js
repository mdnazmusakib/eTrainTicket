const { expect, test } = require('@playwright/test');

// These tests use the real frontend and the real backend. Nothing is faked.
test.describe('Home page', () => {
  test('shows that the backend is online', async ({ page }) => {
    // Act
    await page.goto('/');

    // Assert: Playwright waits a few seconds for the text, because the check takes time.
    await expect(page.getByRole('status')).toHaveText('Backend: online');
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
