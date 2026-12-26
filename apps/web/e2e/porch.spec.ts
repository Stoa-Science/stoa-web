// apps/web/e2e/porch.spec.ts
import { expect, test } from '@playwright/test';

test('public porch routes render', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByTestId('home-hero')).toBeVisible();
	await page.getByTestId('nav-explore').click();
	await expect(page.getByTestId('explore-page')).toBeVisible();
	await page.getByTestId('nav-sign-in').click();
	await expect(page.getByTestId('sign-in-orcid')).toBeVisible();
	await expect(page.getByTestId('sign-in-github')).toBeVisible();
	await expect(page.getByTestId('sign-in-google')).toBeVisible();
	await expect(page.getByTestId('sign-in-microsoft')).toBeVisible();
	await expect(page.getByTestId('sign-in-email')).toBeVisible();
	await page.goto('/legal/privacy');
	await expect(page.getByTestId('privacy-page')).toBeVisible();
	await expect(page.locator('#retention')).toBeVisible();
});
