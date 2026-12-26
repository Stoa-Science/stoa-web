// apps/web/e2e/pools.spec.ts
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

test('discipline grant pools show live totals, opt-in supporters, 95/5 preview, and advisory voting COI guards', async ({
	browser,
	page,
	request
}) => {
	test.skip(!(await localAuthUp(request)), 'Local Supabase is not running');

	const stamp = Date.now();
	const leadEmail = `lead.pool.${stamp}@stoa.test`;
	const voterEmail = `voter.pool.${stamp}@stoa.test`;
	const projectTitle = `Estuary Nutrient Budget ${stamp}`;
	const namedPatron = `Public Pool Patron ${stamp}`;
	const quietPatron = `Quiet Pool Patron ${stamp}`;

	// 1. Lead signs in and lists an active project in the first discipline field.
	await signInWithEmail(page, request, leadEmail);
	const leadToken = await sessionAccessToken(page);
	const leadId = userIdFromToken(leadToken);
	expect(leadId).toMatch(/^[0-9a-f-]{36}$/i);

	await page.getByTestId('dashboard-new').click();
	await page.getByTestId('project-title').fill(projectTitle);
	await page
		.getByTestId('project-plain')
		.fill('Seasonal nitrogen and phosphorus sampling across tidal flats.');
	await page
		.getByTestId('project-abstract')
		.fill('Replicated water column assays and sediment flux cores.');
	await chooseField(page);
	await page.getByTestId('project-save').click();
	await expect(page.getByTestId('project-heading')).toHaveText(projectTitle);

	await page.getByTestId('project-workspace').click();
	await page.getByTestId('workspace-license').selectOption('cc-by-4.0');
	await page.getByTestId('workspace-publish').click();
	await expect(page.getByTestId('workspace-notice')).toContainText('listed');
	const projectId = projectIdFromUrl(page);

	// Look up the project's field_id and field_slug via service role.
	const { apiUrl, serviceRole } = serviceRoleEnv();
	const serviceHeaders = {
		apikey: serviceRole,
		authorization: `Bearer ${serviceRole}`,
		'content-type': 'application/json',
		prefer: 'return=minimal'
	};
	const projRes = await request.get(
		`${apiUrl}/rest/v1/projects?id=eq.${projectId}&select=field_id`,
		{ headers: { apikey: serviceRole, authorization: `Bearer ${serviceRole}` } }
	);
	expect(projRes.ok(), await projRes.text()).toBeTruthy();
	const projRows = (await projRes.json()) as { field_id: string }[];
	const fieldId = projRows[0]?.field_id ?? '';
	expect(fieldId).toMatch(/^[0-9a-f-]{36}$/i);

	const fieldRes = await request.get(
		`${apiUrl}/rest/v1/taxonomy_nodes?id=eq.${fieldId}&select=slug`,
		{ headers: { apikey: serviceRole, authorization: `Bearer ${serviceRole}` } }
	);
	expect(fieldRes.ok(), await fieldRes.text()).toBeTruthy();
	const fieldRows = (await fieldRes.json()) as { slug: string }[];
	const fieldSlug = fieldRows[0]?.slug ?? '';
	expect(fieldSlug.length).toBeGreaterThan(0);

	// Create one named and one quiet direct field pool donor.
	const createUser = async (email: string, fullName: string) => {
		const res = await request.post(`${apiUrl}/auth/v1/admin/users`, {
			headers: {
				apikey: serviceRole,
				authorization: `Bearer ${serviceRole}`,
				'content-type': 'application/json'
			},
			data: {
				email,
				password: `pool-${stamp}-unused`,
				email_confirm: true,
				user_metadata: { full_name: fullName }
			}
		});
		expect(res.ok(), await res.text()).toBeTruthy();
		const body = (await res.json()) as { id: string };
		return body.id;
	};
	const namedId = await createUser(`named.pool.${stamp}@stoa.test`, namedPatron);
	const quietId = await createUser(`quiet.pool.${stamp}@stoa.test`, quietPatron);

	const seedGifts = await request.post(`${apiUrl}/rest/v1/field_pool_gifts`, {
		headers: serviceHeaders,
		data: [
			{
				field_id: fieldId,
				donor_id: namedId,
				amount_usd: 20,
				amount_usdc_base: 20_000_000,
				pool_share_base: 19_000_000,
				treasury_share_base: 1_000_000,
				fee_covered_by_donor: false,
				show_name: true,
				charge_usd: 20,
				status: 'escrowed'
			},
			{
				field_id: fieldId,
				donor_id: quietId,
				amount_usd: 10,
				amount_usdc_base: 10_000_000,
				pool_share_base: 9_500_000,
				treasury_share_base: 500_000,
				fee_covered_by_donor: false,
				show_name: false,
				charge_usd: 10,
				status: 'escrowed'
			}
		]
	});
	expect(seedGifts.ok(), await seedGifts.text()).toBeTruthy();

	// 2. Project lead visits /pools?field=<slug> via the project field link and is blocked from self-voting.
	await page.goto(`/p/${projectId}`);
	await page.getByTestId('project-field-pool-link').click();
	await expect(page.getByTestId('pools-page')).toBeVisible();
	await expect(page.getByTestId('pool-field-select')).toHaveValue(fieldSlug);
	await expect(page.getByTestId('pool-gift-pool-share')).toHaveText('$19.00');
	await expect(page.getByTestId('pool-gift-treasury-share')).toHaveText('$1.00');
	await expect(page.getByTestId('pool-supporters')).toContainText(namedPatron);
	await expect(page.locator('body')).not.toContainText(quietPatron);
	await expect(page.getByTestId('pool-nonbinding-note')).toContainText('non-binding');

	const leadRow = page.locator(`[data-testid="pool-standing-row"][data-project-id="${projectId}"]`);
	await expect(leadRow).toBeVisible();
	await leadRow.getByTestId('pool-vote-select').click();
	await page.getByTestId('pool-vote-submit').click();
	await expect(page.getByTestId('pool-vote-error')).toContainText('cannot record');

	// 3. Sign out and sign in as an independent voter; cast an advisory signal and verify privacy + count.
	await page.goto('/dashboard');
	await page.getByTestId('sign-out').click();
	await expect(page.getByTestId('home-hero')).toBeVisible();

	await signInWithEmail(page, request, voterEmail);
	await page.goto(`/pools?field=${encodeURIComponent(fieldSlug)}`);
	const voterRow = page.locator(
		`[data-testid="pool-standing-row"][data-project-id="${projectId}"]`
	);
	await expect(voterRow).toBeVisible();
	await voterRow.getByTestId('pool-vote-select').click();
	const privateNote = `Private voter rationale ${stamp}`;
	await page.getByTestId('pool-vote-rationale').fill(privateNote);
	await page.getByTestId('pool-vote-submit').click();
	await expect(page.getByTestId('pool-vote-notice')).toContainText('recorded');
	await expect(voterRow.getByTestId('pool-standing-count')).toContainText('1');
	await expect(voterRow.getByTestId('pool-your-pick')).toBeVisible();

	// 4. Logged-out visitor in an isolated browser context sees count 1 and never sees the private rationale.
	const anonContext = await browser.newContext();
	const anonPage = await anonContext.newPage();
	try {
		await anonPage.goto(`/pools?field=${encodeURIComponent(fieldSlug)}`);
		const publicRow = anonPage.locator(
			`[data-testid="pool-standing-row"][data-project-id="${projectId}"]`
		);
		await expect(publicRow.getByTestId('pool-standing-count')).toContainText('1');
		await expect(anonPage.locator('body')).not.toContainText(privateNote);
		await expect(anonPage.getByTestId('pool-vote-sign-in')).toBeVisible();
	} finally {
		await anonContext.close();
	}

	// 5. Signed-in voter withdraws their advisory signal; aggregate count returns to 0.
	await expect(page.getByTestId('pool-vote-withdraw')).toBeVisible();
	await page.getByTestId('pool-vote-withdraw').click();
	await expect(page.getByTestId('pool-vote-notice')).toContainText('withdrawn');
	await expect(
		page
			.locator(`[data-testid="pool-standing-row"][data-project-id="${projectId}"]`)
			.getByTestId('pool-standing-count')
	).toContainText('0');
});
