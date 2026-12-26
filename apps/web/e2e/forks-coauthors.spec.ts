// apps/web/e2e/forks-coauthors.spec.ts
import { execFileSync } from 'node:child_process';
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

test('co-author consent gating, open foundation adoption, and derivative lineage', async ({
	page,
	request
}) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const stamp = Date.now();
	const leadEmail = `lead.collab.${stamp}@stoa.test`;
	const coauthorEmail = `coauthor.collab.${stamp}@stoa.test`;
	const coauthorName = `Dr. Maya Lin ${stamp}`;
	const sourceTitle = `Watershed Baseline Study ${stamp}`;
	const derivativeTitle = `Watershed Follow-Up ${stamp}`;

	const { apiUrl, serviceRole } = serviceRoleEnv();
	const serviceHeaders = {
		apikey: serviceRole,
		authorization: `Bearer ${serviceRole}`,
		'content-type': 'application/json',
		prefer: 'return=minimal'
	};

	// Pre-create the second user with a known ORCID so the lead can search and invite them,
	// and later the second user can adopt the open foundation.
	const createdCoauthor = await request.post(`${apiUrl}/auth/v1/admin/users`, {
		headers: {
			apikey: serviceRole,
			authorization: `Bearer ${serviceRole}`,
			'content-type': 'application/json'
		},
		data: {
			email: coauthorEmail,
			password: `coauthor-${stamp}-unused`,
			email_confirm: true,
			user_metadata: { full_name: coauthorName }
		}
	});
	expect(createdCoauthor.ok(), await createdCoauthor.text()).toBeTruthy();
	const coauthorUser = (await createdCoauthor.json()) as { id?: string };
	expect(coauthorUser.id).toMatch(/^[0-9a-f-]{36}$/i);
	const coauthorOrcid = `0000-0002-${String(stamp).slice(-4)}-${String(stamp).slice(-8, -4)}`;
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
		`update public.users set full_name = '${coauthorName}', affiliation = 'Coastal Field Station', orcid_id = '${coauthorOrcid}', role = 'researcher' where id = '${coauthorUser.id}'::uuid;`
	]);

	// 1. Lead signs in, creates a CC BY 4.0 study, lists it, and invites the co-author.
	await signInWithEmail(page, request, leadEmail);
	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill(sourceTitle);
	await page
		.getByTestId('project-plain')
		.fill('Open watershed readings gathered across seasonal field stations.');
	await page
		.getByTestId('project-abstract')
		.fill('Calibrated conductivity and turbidity transects recorded weekly.');
	await chooseField(page);
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText(sourceTitle);

	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-license').selectOption('cc-by-4.0');
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');

	const sourceId = projectIdFromUrl(page);
	expect(sourceId).toMatch(/^[0-9a-f-]{36}$/i);

	// Search by unique co-author name and send invitation.
	await page.getByTestId('coauthor-search-input').fill(coauthorName);
	await page.getByTestId('coauthor-search-submit').click();
	await expect(page.getByTestId('coauthor-results')).toContainText(coauthorName);
	await page.getByTestId('coauthor-pick').first().click();
	await page.getByTestId('coauthor-invite-note').fill('Field calibration and analysis');
	await page.getByTestId('coauthor-invite-submit').click();
	await expect(page.getByTestId('coauthor-notice')).toContainText('Invitation sent');
	await expect(page.getByTestId('coauthor-list')).toContainText(coauthorName);

	// Sign out and confirm an unaccepted co-author is NOT shown publicly on /p/[id].
	await page.goto('/dashboard');
	await page.getByTestId('sign-out').click();
	await expect(page.getByTestId('home-hero')).toBeVisible();
	await page.goto(`/p/${sourceId}`);
	await expect(page.getByTestId('project-heading')).toHaveText(sourceTitle);
	await expect(page.getByTestId('project-contributors')).toHaveCount(0);

	// Transition source study to open_foundation so the verified co-author can adopt it.
	const openFoundationPatch = await request.patch(`${apiUrl}/rest/v1/projects?id=eq.${sourceId}`, {
		headers: serviceHeaders,
		data: { status: 'open_foundation' }
	});
	expect(openFoundationPatch.ok(), await openFoundationPatch.text()).toBeTruthy();

	// 2. Co-author signs in, sees invitation on /dashboard, accepts it, and sees co-authored credit.
	await signInWithEmail(page, request, coauthorEmail);
	const coauthorToken = await sessionAccessToken(page);
	expect(userIdFromToken(coauthorToken)).toBe(coauthorUser.id);

	await expect(page.getByTestId('dashboard-invites')).toContainText(sourceTitle);
	await page.getByTestId('invite-accept').first().click();
	await expect(page.getByTestId('invite-notice')).toBeVisible();
	await expect(page.getByTestId('dashboard-coauthored')).toContainText(sourceTitle);

	// 3. Visit source project: accepted co-author with ORCID link + Open for Adoption callout appear.
	await page.goto(`/p/${sourceId}`);
	await expect(page.getByTestId('project-contributors')).toContainText(coauthorName);
	await expect(page.getByTestId('contributor-orcid-link')).toHaveAttribute(
		'href',
		`https://orcid.org/${coauthorOrcid}`
	);
	await expect(page.getByTestId('open-foundation-callout')).toBeVisible();

	// 4. Adopt the open foundation through the ForkModal and list the derivative study.
	await page.getByTestId('adopt-foundation-btn').click();
	await expect(page.getByTestId('fork-modal')).toBeVisible();
	await expect(page.getByTestId('fork-license-locked')).toContainText('CC BY 4.0');
	await expect(page.getByTestId('fork-adopt-checkbox')).toBeChecked();
	await page.getByTestId('fork-title-input').fill(derivativeTitle);
	await page.getByTestId('fork-submit').click();

	await expect(page).toHaveURL(/\/workspace\/[0-9a-f-]{36}$/i);
	const derivativeId = projectIdFromUrl(page);
	expect(derivativeId).not.toBe(sourceId);

	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');

	// 5. Verify upstream lineage on derivative, successor + derivatives on source, and Explore badge.
	await page.goto(`/p/${derivativeId}`);
	await expect(page.getByTestId('project-heading')).toHaveText(derivativeTitle);
	await expect(page.getByTestId('project-lineage-parent')).toContainText(sourceTitle);

	await page.goto(`/p/${sourceId}`);
	await expect(page.getByTestId('project-successor-banner')).toContainText(derivativeTitle);
	await expect(page.getByTestId('project-derivatives')).toContainText(derivativeTitle);

	await page.goto('/explore');
	await page.getByTestId('explore-query').fill(derivativeTitle);
	await expect(page.getByTestId('explore-list')).toContainText(derivativeTitle);
	await expect(page.getByTestId('explore-list')).toContainText('Derivative study');
});
