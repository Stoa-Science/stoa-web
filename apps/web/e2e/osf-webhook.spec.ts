// apps/web/e2e/osf-webhook.spec.ts
import { createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
	chooseField,
	functionSecret,
	localAuthUp,
	serviceRoleEnv,
	signInWithEmail
} from './support.ts';

test('a simulated OSF file update posts an activity heartbeat', async ({ page, request }) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');
	const webhookSecret = functionSecret('OSF_WEBHOOK_SECRET');
	const signingSecret = functionSecret('HEARTBEAT_SIGNING_SECRET');
	test.skip(
		webhookSecret.length === 0 || signingSecret.length === 0,
		'OSF webhook and heartbeat signing secrets are not configured'
	);

	const probe = await request
		.post('http://127.0.0.1:54321/functions/v1/osf-webhook', {
			data: {},
			headers: { 'content-type': 'application/json' }
		})
		.catch(() => null);
	test.skip(!probe, 'OSF webhook function is not reachable');

	const ownerEmail = `osf.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, ownerEmail);
	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill('Shared field notebook');
	await page
		.getByTestId('project-plain')
		.fill('Notes from a shared field season, linked from OSF.');
	await page.getByTestId('project-abstract').fill('Daily counts stored beside the project record.');
	await chooseField(page);
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toBeVisible();
	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-license').selectOption('cc-by-4.0');
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toBeVisible();
	const projectId = page.url().split('/').pop() ?? '';

	const { apiUrl, serviceRole } = serviceRoleEnv();
	const nodeId = `node${randomUUID().replaceAll('-', '').slice(0, 8)}`;
	const link = await request.patch(`${apiUrl}/rest/v1/projects?id=eq.${projectId}`, {
		headers: {
			apikey: serviceRole,
			authorization: `Bearer ${serviceRole}`,
			'content-type': 'application/json',
			prefer: 'return=minimal'
		},
		data: { osf_node_id: nodeId }
	});
	expect(link.ok()).toBeTruthy();

	const payload = {
		event: 'file_updated',
		node_id: nodeId,
		delivery_id: `delivery-${randomUUID()}`,
		file: { name: 'private-counts.csv', path: '/private/private-counts.csv' }
	};
	const raw = JSON.stringify(payload);
	const signature = createHmac('sha256', webhookSecret).update(raw).digest('hex');
	const posted = await request.post(`${apiUrl}/functions/v1/osf-webhook`, {
		data: raw,
		headers: {
			'content-type': 'application/json',
			'x-stoa-signature': signature,
			apikey: serviceRole,
			authorization: `Bearer ${serviceRole}`
		}
	});
	expect(posted.ok()).toBeTruthy();
	const body = (await posted.json()) as { ok?: boolean; duplicate?: boolean };
	expect(body.ok).toBeTruthy();

	await page.goto(`/p/${projectId}`);
	const beat = page.getByTestId('heartbeat-item');
	await expect(beat).toContainText('System update: active dataset revision logged via OSF');
	await expect(beat).not.toContainText('private-counts');
	await expect(page.locator('body')).not.toContainText('private-counts.csv');
});
