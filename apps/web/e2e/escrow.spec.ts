// apps/web/e2e/escrow.spec.ts
import { expect, test } from '@playwright/test';
import { chooseField, localAuthUp, signInWithEmail } from './support.ts';

test('project lead sees the gift split and an empty bank transfer', async ({ page, request }) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const email = `donor.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, email);

	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill('River gauge year');
	await page
		.getByTestId('project-plain')
		.fill('We are counting how often the river tops its banks.');
	await page
		.getByTestId('project-abstract')
		.fill('Staff gauges read twice a day for one flood season.');
	await chooseField(page);
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText('River gauge year');
	await expect(page.getByTestId('donate-closed')).toBeVisible();

	const projectUrl = page.url();
	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-license').selectOption('cc-by-4.0');
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toBeVisible();
	await page.goto(projectUrl);

	await expect(page.getByTestId('project-escrow')).toContainText('$0.00');
	await expect(page.getByTestId('donate-not-setup')).toBeVisible();
	await expect(page.getByTestId('tranche-empty')).toBeVisible();
	await expect(page.getByTestId('payout-empty')).toBeVisible();
	await page.getByTestId('donate-amount').fill('10.00');
	await expect(page.getByTestId('donate-split')).toContainText('$9.00');
	await expect(page.getByTestId('donate-split')).toContainText('$0.50');
	await page.getByTestId('donate-fee').check();
	await expect(page.getByTestId('donate-charge')).toHaveText('$10.30');
	await page.getByTestId('donate-submit').click();
	await expect(page.getByTestId('donate-notice')).toContainText('Nothing was charged');
});
