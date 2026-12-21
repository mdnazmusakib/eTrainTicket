const { expect, test } = require('@playwright/test');

const { expectFits } = require('../helpers');

// These tests use the real frontend and the real backend. Nothing is faked.
test.describe('Home page', () => {
  test('shows the way to the search, and no technical status', async ({
    page,
  }) => {
    await page.goto('/');

    // This link comes with the answer of the backend, so the page is complete.
    await expect(
      page.getByRole('link', { name: 'Log in to search' }),
    ).toBeVisible();
    await expect(page.getByText(/backend/i)).toHaveCount(0);
  });

  test('a phone shows the links only after a click on "Menu"', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    const link = page.getByRole('link', { name: 'Train information' });
    const menu = page.getByRole('button', { name: 'Menu' });
    await expect(menu).toBeVisible();
    await expect(link).toBeHidden();

    await menu.click();
    await expect(link).toBeVisible();
    await expectFits(page);
    await page.keyboard.press('Escape');
    await expect(link).toBeHidden();
    await expect(menu).toBeFocused();

    await menu.click();
    await link.click();
    await expect(
      page.getByRole('heading', { name: 'Train information' }),
    ).toBeVisible();
    await expect(link).toBeHidden();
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
    await expect(
      page.getByRole('heading', { name: 'Train tickets, made simple' }),
    ).toBeVisible();
  });
});
