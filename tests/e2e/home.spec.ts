import { expect, test } from '@playwright/test';

test('home page renders SBAE Stage 1 overview', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Societal Benefit Action Engine (SBAE)' }),
  ).toBeVisible();
});
