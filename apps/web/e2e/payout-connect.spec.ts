// apps/web/e2e/payout-connect.spec.ts
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { localAuthUp, sessionAccessToken, signInWithEmail } from './support.ts';

function userIdFromToken(token: string): string {
	const payload = token.split('.')[1] ?? '';
	const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string };
	return json.sub ?? '';
}

test('dashboard bank payout onboarding card stays quiet when unset and renders verified researcher states cleanly', async ({
	page,
	request
}) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const stamp = Date.now();
	const email = `connect.researcher.${stamp}@stoa.test`;

	// Sign in and verify the card stays hidden for a non-ORCID user.
	await signInWithEmail(page, request, email);
	const token = await sessionAccessToken(page);
	const userId = userIdFromToken(token);
	expect(userId).toMatch(/^[0-9a-f-]{36}$/i);

	await expect(page.getByTestId('dashboard-payouts')).toHaveCount(0);

	// Promote user to an ORCID-verified researcher directly in local Postgres.
	const orcid = `0000-0002-${String(stamp).slice(-4)}-${String(stamp).slice(-8, -4)}`;
	execFileSync('docker', [
		'exec',
		'supabase_db_stoa',
		'psql',
		'-U',
		'postgres',
		'-d',
		'postgres',
		'-v',
		'ON_ERROR_STOP=1',
		'-c',
		`update public.users set orcid_id = '${orcid}', role = 'researcher' where id = '${userId}'::uuid;`
	]);

	// 1. Quiet when stripe-connect returns not_set_up.
	await page.route('**/functions/v1/stripe-connect', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ status: 'not_set_up' })
		});
	});
	await page.goto('/dashboard');
	await expect(page.getByTestId('dashboard-page')).toBeVisible();
	await expect(page.getByTestId('dashboard-payouts')).toHaveCount(0);

	// 2. Not connected state shows calm setup CTA and never surfaces Stripe account IDs.
	await page.unroute('**/functions/v1/stripe-connect');
	await page.route('**/functions/v1/stripe-connect', async (route) => {
		if (route.request().method() === 'GET') {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ status: 'not_connected' })
			});
			return;
		}
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ status: 'not_set_up' })
		});
	});
	await page.goto('/dashboard');
	await expect(page.getByTestId('dashboard-payouts')).toBeVisible();
	await expect(page.getByTestId('payouts-cta')).toHaveText('Set up bank payouts');
	await expect(page.getByTestId('dashboard-payouts')).not.toContainText('acct_');

	// 3. Pending + ?payouts=refresh shows calm refresh prompt and Continue button.
	await page.unroute('**/functions/v1/stripe-connect');
	await page.route('**/functions/v1/stripe-connect', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ status: 'pending', detailsSubmitted: false })
		});
	});
	await page.goto('/dashboard?payouts=refresh');
	await expect(page.getByTestId('payouts-return-notice')).toContainText('expired');
	await expect(page.getByTestId('payouts-cta')).toHaveText('Continue bank payout setup');

	// 4. Ready + ?payouts=return shows live verified badge and Manage button.
	await page.unroute('**/functions/v1/stripe-connect');
	await page.route('**/functions/v1/stripe-connect', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ status: 'ready' })
		});
	});
	await page.goto('/dashboard?payouts=return');
	await expect(page.getByTestId('payouts-return-notice')).toContainText(
		'Returned from bank payout'
	);
	await expect(page.getByTestId('payouts-status-badge')).toHaveText('Ready for payouts');
	await expect(page.getByTestId('payouts-cta')).toHaveText('Manage bank details');
});
