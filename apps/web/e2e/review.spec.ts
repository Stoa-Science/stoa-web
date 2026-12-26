// apps/web/e2e/review.spec.ts
import { createHash } from 'node:crypto';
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

test('external reviewer posts a reproducibility check on a revision', async ({ page, request }) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const ownerEmail = `lead.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, ownerEmail);
	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill('Point counts on the ridge');
	await page
		.getByTestId('project-plain')
		.fill('We counted birds along one ridge and wrote down the quiet hours.');
	await page
		.getByTestId('project-abstract')
		.fill('Three morning counts, no playback, notes kept with the project.');
	await chooseField(page);
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText('Point counts on the ridge');

	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-license').selectOption('cc-by-4.0');
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');

	const projectId = projectIdFromUrl(page);
	expect(projectId).toMatch(/^[0-9a-f-]{36}$/i);
	const token = await sessionAccessToken(page);
	const { apiUrl, serviceRole } = serviceRoleEnv();
	const anon = anonKey();
	expect(token.length > 0 && anon.length > 0).toBeTruthy();
	const commitHash = createHash('sha1').update(`${projectId}:${Date.now()}`).digest('hex');
	const commitResponse = await request.post(`${apiUrl}/rest/v1/commits`, {
		headers: {
			apikey: anon,
			authorization: `Bearer ${token}`,
			'content-type': 'application/json',
			prefer: 'return=minimal'
		},
		data: {
			project_id: projectId,
			commit_hash: commitHash,
			summary: 'Point counts, first pass',
			is_milestone: false
		}
	});
	expect(commitResponse.ok(), await commitResponse.text()).toBeTruthy();

	await page.goto('/dashboard');
	await page.getByTestId('sign-out').click();
	await expect(page.getByTestId('home-hero')).toBeVisible();

	await signInWithEmail(page, request, `reviewer.${Date.now()}@stoa.test`);
	await page.goto(`/p/${projectId}`);
	await expect(page.getByTestId('project-workspace')).toHaveCount(0);
	await expect(page.getByTestId('revision-item')).toContainText(
		'Revision 1: Point counts, first pass'
	);
	await expect(page.locator('body')).not.toContainText(commitHash);

	await page.getByTestId('review-category').selectOption('reproducibility_check');
	await page
		.getByTestId('review-revision')
		.selectOption({ label: 'Revision 1: Point counts, first pass' });
	await page
		.getByTestId('review-body')
		.fill('I repeated the morning counts and heard the same quiet hours.');
	await page.getByTestId('review-submit').click();

	const note = page.getByTestId('review-item');
	await expect(note).toContainText('Reproducibility check');
	await expect(note).toContainText('Revision 1: Point counts, first pass');
	await expect(note).toContainText('same quiet hours');
	await expect(note).not.toContainText(commitHash);

	await page.getByTestId('review-reply-body').fill('The second afternoon matched the first.');
	await page.getByTestId('review-reply-submit').click();
	await expect(page.getByTestId('review-reply')).toContainText('second afternoon');

	const reviews = await request.get(
		`${apiUrl}/rest/v1/review_threads?project_id=eq.${projectId}&parent_id=is.null&select=commit_hash,category`,
		{
			headers: {
				apikey: serviceRole,
				authorization: `Bearer ${serviceRole}`
			}
		}
	);
	expect(reviews.ok()).toBeTruthy();
	const rows = (await reviews.json()) as { commit_hash: string; category: string }[];
	expect(rows).toEqual([{ commit_hash: commitHash, category: 'reproducibility_check' }]);
});
