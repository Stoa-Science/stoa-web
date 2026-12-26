// apps/web/e2e/moderation.spec.ts
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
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

test('readers can report concerns on staging and staff can apply takedown in /moderation', async ({
	page,
	request
}) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const stamp = Date.now();
	const projectTitle = `River acoustic log ${stamp}`;
	const authorEmail = `author-mod.${stamp}@stoa.test`;
	await signInWithEmail(page, request, authorEmail);

	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill(projectTitle);
	await page.getByTestId('project-plain').fill('Hydrophone recordings along the north reach.');
	await page
		.getByTestId('project-abstract')
		.fill('Continuous underwater acoustic samples from three bridge stations.');
	await chooseField(page);
	await page.getByTestId('project-license').selectOption('cc-by-4.0');
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText(projectTitle);

	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');
	const projectId = projectIdFromUrl(page);

	const authorToken = await sessionAccessToken(page);
	const authorId = userIdFromToken(authorToken);
	const { apiUrl, serviceRole } = serviceRoleEnv();
	const serviceHeaders = {
		apikey: serviceRole,
		authorization: `Bearer ${serviceRole}`,
		'content-type': 'application/json',
		prefer: 'return=representation'
	};

	const oid = createHash('sha256').update(`acoustic-${projectId}`).digest('hex');
	const commitHash = createHash('sha1').update(`commit-${projectId}`).digest('hex');

	const blobRes = await request.post(`${apiUrl}/rest/v1/object_blobs`, {
		headers: serviceHeaders,
		data: {
			oid,
			size_bytes: 512,
			storage_profile: 'r2',
			storage_key: `blobs/sha256/${oid.slice(0, 2)}/${oid.slice(2, 4)}/${oid}`,
			verified: true
		}
	});
	expect(blobRes.ok(), await blobRes.text()).toBeTruthy();

	const commitRes = await request.post(`${apiUrl}/rest/v1/commits`, {
		headers: serviceHeaders,
		data: {
			project_id: projectId,
			commit_hash: commitHash,
			summary: 'Initial hydrophone dataset',
			author_id: authorId,
			is_milestone: false
		}
	});
	expect(commitRes.ok(), await commitRes.text()).toBeTruthy();

	const artifactRes = await request.post(`${apiUrl}/rest/v1/published_artifacts`, {
		headers: serviceHeaders,
		data: {
			project_id: projectId,
			commit_hash: commitHash,
			path: 'datasets/bridge-samples.csv',
			oid,
			size_bytes: 512,
			declared_mime: 'text/csv',
			kind: 'dataset',
			license: 'cc-by-4.0',
			language_code: 'en',
			takedown_state: 'live',
			takedown_notice: null
		}
	});
	expect(artifactRes.ok(), await artifactRes.text()).toBeTruthy();
	const artifacts = (await artifactRes.json()) as { id: string }[];
	const artifactId = artifacts[0]?.id ?? '';
	expect(artifactId).toBeTruthy();

	// Enable staging publishing + moderation status via route intercept.
	await page.route('**/functions/v1/publishing-status', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				enabled: true,
				moderation_enabled: true,
				web_upload_max_bytes: 104_857_600,
				desktop_upload_max_bytes: 5_368_709_120,
				project_quota_bytes: 1_073_741_824
			})
		});
	});

	// Non-staff user is blocked from /moderation and does not see the nav link.
	await expect(page.getByTestId('nav-moderation')).toHaveCount(0);
	await page.goto('/moderation');
	await expect(page.getByTestId('moderation-forbidden')).toBeVisible();

	// Forward browser content-report call directly into real Postgres under caller session (same as Edge Function).
	await page.route('**/functions/v1/content-report', async (route) => {
		const payload = route.request().postDataJSON() as {
			project_id: string;
			artifact_id: string | null;
			category: string;
			body: string;
		};
		const authHeader = route.request().headers()['authorization'] ?? '';
		const inserted = await request.post(
			`${apiUrl}/rest/v1/content_reports?select=id,project_id,artifact_id,reporter_id,category,body,status,created_at`,
			{
				headers: {
					apikey: route.request().headers()['apikey'] ?? '',
					authorization: authHeader,
					'content-type': 'application/json',
					prefer: 'return=representation'
				},
				data: payload
			}
		);
		const rows = (await inserted.json()) as unknown[];
		await route.fulfill({
			status: inserted.ok() ? 201 : 400,
			contentType: 'application/json',
			body: JSON.stringify(
				inserted.ok() ? { ok: true, report: rows[0] } : { ok: false, error: 'invalid_payload' }
			)
		});
	});

	await page.goto(`/p/${projectId}`);
	await expect(page.getByTestId('report-project-btn')).toBeVisible();
	await page.getByTestId('artifact-report').click();
	await expect(page.getByTestId('report-modal')).toBeVisible();
	await expect(page.getByTestId('report-staging-notice')).toContainText('staging');
	await page.getByTestId('report-category').selectOption('privacy');
	await page
		.getByTestId('report-body')
		.fill('This CSV includes personal GPS coordinates of private landowner wells.');
	await page.getByTestId('report-submit').click();
	await expect(page.getByTestId('report-notice')).toContainText('recorded for staff review');
	await page.getByTestId('report-cancel').click();

	// Promote a fresh moderator user and sign in to verify /moderation queue + takedown + tombstone.
	await page.goto('/dashboard');
	await page.getByTestId('sign-out').click();
	await expect(page.getByTestId('home-hero')).toBeVisible();

	const modEmail = `mod.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, modEmail);
	const modToken = await sessionAccessToken(page);
	const modId = userIdFromToken(modToken);

	expect(modId).toMatch(/^[0-9a-f-]{36}$/i);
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
		`update public.users set role = 'moderator' where id = '${modId}'::uuid;`
	]);

	await page.route('**/functions/v1/moderate-content', async (route) => {
		const payload = route.request().postDataJSON() as {
			project_id: string;
			artifact_id: string | null;
			report_id: string | null;
			kind: string;
			reason: string;
			public_notice: string | null;
		};
		const rpc = await request.post(`${apiUrl}/rest/v1/rpc/apply_moderation_action`, {
			headers: {
				apikey: route.request().headers()['apikey'] ?? '',
				authorization: route.request().headers()['authorization'] ?? '',
				'content-type': 'application/json'
			},
			data: {
				target_project_id: payload.project_id,
				action_kind: payload.kind,
				action_reason: payload.reason,
				target_artifact_id: payload.artifact_id,
				target_report_id: payload.report_id,
				action_public_notice: payload.public_notice
			}
		});
		const actionId = await rpc.json();
		await route.fulfill({
			status: rpc.ok() ? 200 : 400,
			contentType: 'application/json',
			body: JSON.stringify(
				rpc.ok() ? { ok: true, action_id: actionId } : { ok: false, error: 'unavailable' }
			)
		});
	});

	await page.reload();
	await expect(page.getByTestId('nav-moderation')).toBeVisible();
	await page.getByTestId('nav-moderation').click();
	await expect(page.getByTestId('moderation-queue')).toBeVisible();

	const card = page.getByTestId('moderation-report-card').filter({ hasText: projectTitle });
	await expect(card).toBeVisible();
	await card.getByTestId('moderation-action-kind').selectOption('takedown');
	await card
		.getByTestId('moderation-reason')
		.fill('Confirmed private landowner coordinates present in dataset.');
	await card
		.getByTestId('moderation-public-notice')
		.fill('Removed to protect private location data.');
	await card.getByTestId('moderation-apply').click();
	await expect(page.getByTestId('moderation-notice')).toContainText('recorded');
	await expect(page.getByTestId('moderation-audit-log')).toContainText(
		'Confirmed private landowner coordinates present in dataset.'
	);

	await page.goto(`/p/${projectId}`);
	await expect(page.getByTestId('artifact-tombstone')).toContainText(
		'Removed to protect private location data.'
	);
	await expect(page.getByTestId('artifact-download')).toHaveCount(0);
});
