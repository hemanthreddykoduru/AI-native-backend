import { test, expect } from '@playwright/test';

test.describe('web shell stub', () => {
  test.skip('renders home page (enabled when web server is wired in T05)', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('PROJECT_NAME');
  });
});
