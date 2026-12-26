// apps/web/e2e/draft.spec.ts
import { expect, test } from '@playwright/test';
import {
	anonKey,
	chooseField,
	localAuthUp,
	projectIdFromUrl,
	sessionAccessToken,
	signInWithEmail
} from './support.ts';

test('researcher creates a draft and opens it', async ({ page, request }) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const email = `researcher.${Date.now()}@stoa.test`;
	await signInWithEmail(page, request, email);

	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill('Quiet field season');
	await page
		.getByTestId('project-plain')
		.fill('We listened for birds and heard fewer than last year.');
	await page.getByTestId('project-abstract').fill('Point counts across three sites, no playback.');
	await chooseField(page);
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText('Quiet field season');
	await expect(page.getByTestId('plain-summary')).toContainText('fewer than last year');
	await expect(page.getByTestId('revisions-empty')).toBeVisible();

	const projectId = projectIdFromUrl(page);
	const token = await sessionAccessToken(page);
	const anon = anonKey();
	test.skip(
		projectId.length === 0 || token.length === 0 || anon.length === 0,
		'No session to record a revision'
	);

	const hash = `${Date.now().toString(16)}`.padEnd(40, 'a').slice(0, 40);
	const recorded = await request.post('http://127.0.0.1:54321/rest/v1/commits', {
		headers: {
			apikey: anon,
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json',
			Prefer: 'return=minimal'
		},
		data: {
			project_id: projectId,
			commit_hash: hash,
			summary: 'Evening notes from the ridge',
			is_milestone: true
		}
	});
	expect(recorded.ok(), await recorded.text()).toBeTruthy();
	await page.reload();
	await expect(page.getByTestId('revision-item')).toContainText(
		'Revision 1: Evening notes from the ridge'
	);
	await expect(page.getByTestId('revision-item')).toContainText('Milestone');
	await expect(page.getByTestId('revision-item')).not.toContainText(hash);
});
