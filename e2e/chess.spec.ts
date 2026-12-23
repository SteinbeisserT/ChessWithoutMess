import { expect, test } from '@playwright/test';

test.describe('Mitternachts-Salon Schach', () => {
  test('renders flat cartoon menu, opens figures gallery, switches language, and starts local 2P game', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Mitternachts-/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gegen Bots spielen' })).toBeVisible();

    // Open Figures gallery and return
    await page.getByRole('button', { name: 'Figuren ansehen' }).click();
    await expect(page.getByRole('heading', { name: 'Figuren-Sammlung' })).toBeVisible();
    await page.getByRole('button', { name: 'Zurück zum Menü' }).click();

    // Switch language via Settings
    await page.getByRole('button', { name: 'Einstellungen' }).click();
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Deutsch' }).click();
    await page.getByRole('button', { name: 'Zurück zum Menü' }).click();

    // Start Local 2P game
    await page.getByRole('button', { name: 'Zu zweit an einem Gerät' }).click();
    await page.getByRole('button', { name: 'Partie starten' }).click();
    await expect(page.getByRole('heading', { name: 'Züge' })).toBeVisible();

    // Click-to-move e2 -> e4
    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await expect(page.getByRole('button', { name: 'e4' })).toBeVisible();
  });

  test('starts a bot game with Lina and toggles mute', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Gegen Bots spielen' }).click();
    await page.getByRole('button', { name: /Lina/ }).click();
    await page.getByRole('button', { name: 'Partie starten' }).click();
    await expect(page.getByText('Lina')).toBeVisible();

    await page.getByRole('button', { name: 'Ton aus' }).click();
    await expect(page.getByRole('button', { name: 'Ton an' })).toBeVisible();
  });
});
