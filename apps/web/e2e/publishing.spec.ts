// apps/web/e2e/publishing.spec.ts
import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
	chooseField,
	localAuthUp,
	projectIdFromUrl,
	serviceRoleEnv,
	signInWithEmail
} from './support.ts';

test('explicit license is required to publish, locks afterward, and Explore filters by language', async ({
	page,
	request
}) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const uniqueTitle = `Estudio del rio ${Date.now()}`;
	const email = `author.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, email);

	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill(uniqueTitle);
	await page.getByTestId('project-plain').fill('Mediciones diarias del caudal en la cuenca alta.');
	await page
		.getByTestId('project-abstract')
		.fill('Registro continuo con escalas limnimetricas durante doce meses.');
	await chooseField(page);
	await page.getByTestId('project-language').selectOption('es');
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText(uniqueTitle);
	await expect(page.getByTestId('project-language-badge')).toHaveText('Spanish');

	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('form-error')).toContainText('Choose a license');

	await page.getByTestId('workspace-license').selectOption('cc-by-4.0');
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');
	await expect(page.getByTestId('workspace-license')).toBeDisabled();
	await expect(page.getByTestId('workspace-language')).toBeDisabled();
	await expect(page.getByTestId('license-locked-note')).toBeVisible();

	const projectId = projectIdFromUrl(page);
	await page.goto(`/p/${projectId}`);
	await expect(page.getByTestId('project-license-badge')).toHaveText('CC BY 4.0');
	await expect(page.getByTestId('project-language-badge')).toHaveText('Spanish');

	await page.goto('/explore');
	await page.getByTestId('explore-language').selectOption('es');
	await expect(page.getByTestId('explore-list')).toContainText(uniqueTitle);
	await page.getByTestId('explore-language').selectOption('fr');
	await expect(page.locator('body')).not.toContainText(uniqueTitle);
});

test('workspace publishing handles quiet mode, size guard, upload pipeline, downloads, and tombstones', async ({
	page,
	request
}) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const email = `publisher.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, email);

	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill('Archive pipeline check');
	await page.getByTestId('project-plain').fill('Checking manuscript and dataset archiving.');
	await page.getByTestId('project-abstract').fill('End to end browser upload and tombstone check.');
	await chooseField(page);
	await page.getByTestId('project-license').selectOption('cc0-1.0');
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText('Archive pipeline check');

	const projectId = projectIdFromUrl(page);

	// Quiet mode when publishing-status is disabled.
	await page.route('**/functions/v1/publishing-status', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				enabled: false,
				moderation_enabled: false,
				web_upload_max_bytes: 104_857_600,
				desktop_upload_max_bytes: 5_368_709_120,
				project_quota_bytes: 1_073_741_824
			})
		});
	});
	await page.goto(`/workspace/${projectId}`);
	await expect(page.getByTestId('workspace-title')).toBeVisible();
	await expect(page.getByTestId('workspace-publishing')).toHaveCount(0);

	// Enable publishing with a tight 512-byte web limit to exercise the desktop guidance guard.
	await page.unroute('**/functions/v1/publishing-status');
	await page.route('**/functions/v1/publishing-status', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				enabled: true,
				moderation_enabled: true,
				web_upload_max_bytes: 512,
				desktop_upload_max_bytes: 5_368_709_120,
				project_quota_bytes: 1_073_741_824
			})
		});
	});

	let intentCalls = 0;
	let putChecksumHeader = '';
	let putDispositionHeader = '';
	const uploadId = '11111111-1111-4111-8111-111111111111';
	const presignedPutUrl =
		'https://mock-r2.r2.cloudflarestorage.com/stoa-objects-test/blobs/sha256/ab/cd/test';

	await page.route('**/functions/v1/upload-intent', async (route) => {
		intentCalls += 1;
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				ok: true,
				upload_id: uploadId,
				deduped: false,
				upload_url: presignedPutUrl,
				method: 'PUT',
				required_headers: {
					'Content-Type': 'application/octet-stream',
					'Content-Disposition': 'attachment',
					'x-amz-checksum-sha256': 'mockchecksum=='
				},
				expires_at: new Date(Date.now() + 900_000).toISOString()
			})
		});
	});

	await page.route(presignedPutUrl, async (route) => {
		const headers = route.request().headers();
		putChecksumHeader = headers['x-amz-checksum-sha256'] ?? '';
		putDispositionHeader = headers['content-disposition'] ?? '';
		await route.fulfill({ status: 200, body: '' });
	});

	await page.route('**/functions/v1/upload-finalize', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				ok: true,
				commit_hash: 'a'.repeat(40),
				artifact: {
					id: '22222222-2222-4222-8222-222222222222',
					project_id: projectId,
					commit_hash: 'a'.repeat(40),
					path: 'manuscript/manuscript.md',
					oid: 'b'.repeat(64),
					size_bytes: 28,
					declared_mime: 'text/markdown',
					kind: 'manuscript',
					license: 'cc0-1.0',
					language_code: 'en',
					takedown_state: 'live',
					takedown_notice: null,
					created_at: new Date().toISOString()
				}
			})
		});
	});

	await page.reload();
	await expect(page.getByTestId('workspace-publishing')).toBeVisible();

	// Oversized dataset file triggers fast-fail desktop guidance without calling upload-intent.
	await page.getByTestId('publish-file-input').setInputFiles({
		name: 'huge-sensor-dump.csv',
		mimeType: 'text/csv',
		buffer: Buffer.alloc(1024, 'x')
	});
	await expect(page.getByTestId('upload-too-large')).toContainText('desktop app');
	expect(intentCalls).toBe(0);

	// Publish manuscript snapshot through upload-intent -> PUT -> upload-finalize.
	await page.getByTestId('manuscript-input').fill('# River notes\n\nFirst draft.');
	await page.getByTestId('publish-manuscript-btn').click();
	await expect(page.getByTestId('publish-file-notice')).toContainText('File published');
	expect(intentCalls).toBe(1);
	expect(putChecksumHeader).toBe('mockchecksum==');
	expect(putDispositionHeader).toBe('attachment');

	// Publish the project and seed one live + one taken_down artifact in real DB via service role.
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');

	const { apiUrl, serviceRole } = serviceRoleEnv();
	const serviceHeaders = {
		apikey: serviceRole,
		authorization: `Bearer ${serviceRole}`,
		'content-type': 'application/json',
		prefer: 'return=minimal'
	};
	const liveOid = createHash('sha256').update(`live-${projectId}`).digest('hex');
	const removedOid = createHash('sha256').update(`removed-${projectId}`).digest('hex');
	const commitHash = createHash('sha1').update(`rev-${projectId}`).digest('hex');

	const projectLookup = await request.get(
		`${apiUrl}/rest/v1/projects?id=eq.${projectId}&select=owner_id`,
		{
			headers: serviceHeaders
		}
	);
	const ownerRows = (await projectLookup.json()) as { owner_id: string }[];
	const ownerId = ownerRows[0]?.owner_id ?? '';
	expect(ownerId).toBeTruthy();

	const blobInsert = await request.post(`${apiUrl}/rest/v1/object_blobs`, {
		headers: serviceHeaders,
		data: [
			{
				oid: liveOid,
				size_bytes: 128,
				storage_profile: 'r2',
				storage_key: `blobs/sha256/${liveOid.slice(0, 2)}/${liveOid.slice(2, 4)}/${liveOid}`,
				verified: true
			},
			{
				oid: removedOid,
				size_bytes: 256,
				storage_profile: 'r2',
				storage_key: `blobs/sha256/${removedOid.slice(0, 2)}/${removedOid.slice(2, 4)}/${removedOid}`,
				verified: true
			}
		]
	});
	expect(blobInsert.ok(), await blobInsert.text()).toBeTruthy();

	const commitInsert = await request.post(`${apiUrl}/rest/v1/commits`, {
		headers: serviceHeaders,
		data: {
			project_id: projectId,
			commit_hash: commitHash,
			summary: 'Published manuscript and dataset',
			author_id: ownerId,
			is_milestone: false
		}
	});
	expect(commitInsert.ok(), await commitInsert.text()).toBeTruthy();

	const artifactInsert = await request.post(`${apiUrl}/rest/v1/published_artifacts`, {
		headers: serviceHeaders,
		data: [
			{
				project_id: projectId,
				commit_hash: commitHash,
				path: 'datasets/readings.csv',
				oid: liveOid,
				size_bytes: 128,
				declared_mime: 'text/csv',
				kind: 'dataset',
				license: 'cc0-1.0',
				language_code: 'en',
				takedown_state: 'live',
				takedown_notice: null
			},
			{
				project_id: projectId,
				commit_hash: commitHash,
				path: 'supplements/redacted.pdf',
				oid: removedOid,
				size_bytes: 256,
				declared_mime: 'application/pdf',
				kind: 'supplement',
				license: 'cc0-1.0',
				language_code: 'en',
				takedown_state: 'taken_down',
				takedown_notice: 'Removed due to third-party copyright claim.'
			}
		]
	});
	expect(artifactInsert.ok(), await artifactInsert.text()).toBeTruthy();

	let artifactUrlMethod = '';
	let artifactUrlHasQueryJwt = false;
	await page.route('**/functions/v1/artifact-url', async (route) => {
		artifactUrlMethod = route.request().method();
		artifactUrlHasQueryJwt =
			route.request().url().includes('token') || route.request().url().includes('jwt');
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				ok: true,
				url: 'https://mock-r2.r2.cloudflarestorage.com/stoa-objects-test/download-ok',
				filename: 'readings.csv',
				size_bytes: 128,
				sha256: liveOid,
				expires_at: new Date(Date.now() + 120_000).toISOString()
			})
		});
	});
	await page.route(
		'https://mock-r2.r2.cloudflarestorage.com/stoa-objects-test/download-ok',
		async (route) => {
			await route.fulfill({
				status: 200,
				headers: {
					'content-type': 'application/octet-stream',
					'content-disposition': 'attachment; filename="readings.csv"'
				},
				body: 'time,level\n1,2.5\n'
			});
		}
	);

	await page.goto(`/p/${projectId}`);
	await expect(page.getByTestId('published-artifacts')).toBeVisible();
	const items = page.getByTestId('artifact-item');
	await expect(items).toHaveCount(2);

	const liveRow = items.filter({ hasText: 'readings.csv' });
	await expect(liveRow.getByTestId('artifact-download')).toBeVisible();
	await expect(liveRow.getByTestId('artifact-tombstone')).toHaveCount(0);

	const removedRow = items.filter({ hasText: 'redacted.pdf' });
	await expect(removedRow.getByTestId('artifact-tombstone')).toContainText(
		'Removed due to third-party copyright claim.'
	);
	await expect(removedRow.getByTestId('artifact-download')).toHaveCount(0);

	await liveRow.getByTestId('artifact-download').click();
	await expect.poll(() => artifactUrlMethod).toBe('POST');
	expect(artifactUrlHasQueryJwt).toBe(false);
});
