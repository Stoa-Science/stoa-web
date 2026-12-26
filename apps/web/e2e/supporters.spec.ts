// apps/web/e2e/supporters.spec.ts
import { expect, test } from '@playwright/test';
import {
	anonKey,
	chooseField,
	localAuthUp,
	projectIdFromUrl,
	serviceRoleEnv,
	sessionAccessToken,
	signInWithEmail
} from './support.ts';

function userIdFromToken(token: string): string {
	const payload = token.split('.')[1] ?? '';
	const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string };
	return json.sub ?? '';
}

test('a logged-out visitor sees the total and only opted-in names', async ({ page, request }) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const ownerEmail = `lead.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, ownerEmail);
	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill('Public gauge fund');
	await page
		.getByTestId('project-plain')
		.fill('Neighbors are paying for one more year of river readings.');
	await page
		.getByTestId('project-abstract')
		.fill('Staff gauges read twice a day, with the total shown on the project page.');
	await chooseField(page);
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText('Public gauge fund');
	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-license').selectOption('cc-by-4.0');
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');

	const projectId = projectIdFromUrl(page);
	expect(projectId).toMatch(/^[0-9a-f-]{36}$/i);
	await page.goto(`/p/${projectId}`);
	await expect(page.getByTestId('donate-show-name')).not.toBeChecked();

	const token = await sessionAccessToken(page);
	const anon = anonKey();
	const leadId = userIdFromToken(token);
	expect(token.length > 0 && anon.length > 0 && leadId.length > 0).toBeTruthy();

	const { apiUrl, serviceRole } = serviceRoleEnv();
	const quietEmail = `quiet.${Date.now()}@stoa.test`;
	const created = await request.post(`${apiUrl}/auth/v1/admin/users`, {
		headers: {
			apikey: serviceRole,
			authorization: `Bearer ${serviceRole}`,
			'content-type': 'application/json'
		},
		data: {
			email: quietEmail,
			password: `quiet-${Date.now()}-not-used`,
			email_confirm: true,
			user_metadata: { full_name: 'Quiet Patron' }
		}
	});
	expect(created.ok(), await created.text()).toBeTruthy();
	const quiet = (await created.json()) as { id?: string };
	expect(quiet.id).toBeTruthy();

	const rename = await request.patch(`${apiUrl}/rest/v1/users?id=eq.${leadId}`, {
		headers: {
			apikey: anon,
			authorization: `Bearer ${token}`,
			'content-type': 'application/json',
			prefer: 'return=minimal'
		},
		data: { full_name: 'Visible Patron' }
	});
	expect(rename.ok(), await rename.text()).toBeTruthy();

	const serviceHeaders = {
		apikey: serviceRole,
		authorization: `Bearer ${serviceRole}`,
		'content-type': 'application/json',
		prefer: 'return=minimal'
	};
	const gifts = await request.post(`${apiUrl}/rest/v1/donations`, {
		headers: serviceHeaders,
		data: [
			{
				project_id: projectId,
				donor_id: leadId,
				amount_usd: 25,
				status: 'escrowed',
				show_name: true
			},
			{
				project_id: projectId,
				donor_id: quiet.id,
				amount_usd: 9,
				status: 'escrowed',
				show_name: false
			}
		]
	});
	expect(gifts.ok(), await gifts.text()).toBeTruthy();

	const balance = await request.patch(`${apiUrl}/rest/v1/projects?id=eq.${projectId}`, {
		headers: serviceHeaders,
		data: { escrow_balance_usdc: 40 }
	});
	expect(balance.ok(), await balance.text()).toBeTruthy();

	await page.goto('/dashboard');
	await page.getByTestId('sign-out').click();
	await expect(page.getByTestId('home-hero')).toBeVisible();
	await page.goto(`/p/${projectId}`);
	await expect(page.getByTestId('project-escrow')).toContainText('$40.00');
	await expect(page.getByTestId('supporter-list')).toContainText('Visible Patron');
	await expect(page.getByTestId('supporter-list')).toContainText('$25.00');
	await expect(page.locator('body')).not.toContainText('Quiet Patron');
});
