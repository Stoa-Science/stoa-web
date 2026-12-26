// apps/web/e2e/support.ts
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

const mailpit = 'http://127.0.0.1:54324';

export async function localAuthUp(request: APIRequestContext): Promise<boolean> {
	const health = await request.get('http://127.0.0.1:54321/auth/v1/health').catch(() => null);
	return Boolean(health?.ok());
}

export async function signInWithEmail(
	page: Page,
	request: APIRequestContext,
	email: string
): Promise<void> {
	await page.goto('/sign-in');
	await page.getByTestId('sign-in-email').fill(email);
	await page.getByTestId('sign-in-submit').click();
	await expect(page.getByTestId('sign-in-sent')).toBeVisible();
	const link = await mailLink(page, request, email);
	await page.goto(link);
	await expect(page.getByTestId('dashboard-page')).toBeVisible();
}

async function mailLink(page: Page, request: APIRequestContext, email: string): Promise<string> {
	let link = '';
	for (let attempt = 0; attempt < 20 && !link; attempt += 1) {
		const search = await request.get(`${mailpit}/api/v1/search?query=${encodeURIComponent(email)}`);
		const body = (await search.json()) as {
			messages?: { ID: string }[];
			Messages?: { ID: string }[];
		};
		const messages = body.messages ?? body.Messages ?? [];
		if (messages[0]) {
			const message = await request.get(`${mailpit}/api/v1/message/${messages[0].ID}`);
			const mail = (await message.json()) as { HTML?: string; Text?: string };
			const raw = `${mail.HTML ?? ''} ${mail.Text ?? ''}`;
			const match = raw.match(/https?:\/\/[^"'\s]+auth\/callback[^"'\s]*/);
			if (match) link = match[0].replaceAll('&amp;', '&');
		}
		if (!link) await page.waitForTimeout(500);
	}
	expect(link, 'sign-in email').not.toBe('');
	return link;
}

export function anonKey(): string {
	try {
		const text = readFileSync(new URL('../.env', import.meta.url), 'utf8');
		const line = text.split('\n').find((row) => row.startsWith('PUBLIC_SUPABASE_ANON_KEY='));
		return line?.slice('PUBLIC_SUPABASE_ANON_KEY='.length).trim().replace(/^"|"$/g, '') ?? '';
	} catch {
		return '';
	}
}

export async function sessionAccessToken(page: Page): Promise<string> {
	return page.evaluate(() => {
		for (const key of Object.keys(localStorage)) {
			if (!key.startsWith('sb-')) continue;
			const raw = localStorage.getItem(key);
			if (!raw) continue;
			try {
				const parsed = JSON.parse(raw) as { access_token?: string };
				if (parsed.access_token) return parsed.access_token;
			} catch {
				// The next key may hold the session.
			}
		}
		return '';
	});
}

export function projectIdFromUrl(page: Page): string {
	return new URL(page.url()).pathname.split('/').filter(Boolean).at(-1) ?? '';
}

// apps/web/e2e is three levels below the stoa-web repository root.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

function supabaseCheckoutDir(): string {
	return resolve(repoRoot, process.env.STOA_SUPABASE_DIR?.trim() || '../stoa-supabase');
}

export function serviceRoleEnv(): { apiUrl: string; serviceRole: string } {
	const envApiUrl =
		process.env.SUPABASE_API_URL?.trim() || process.env.PUBLIC_SUPABASE_URL?.trim() || '';
	const envServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
	if (envApiUrl && envServiceRole) return { apiUrl: envApiUrl, serviceRole: envServiceRole };
	const output = execSync('pnpm exec supabase status -o env', {
		cwd: supabaseCheckoutDir(),
		encoding: 'utf8'
	});
	const values = new Map<string, string>();
	for (const line of output.split('\n')) {
		const match = line.match(/^([A-Z0-9_]+)="(.*)"$/);
		if (match) values.set(match[1], match[2]);
	}
	const apiUrl = values.get('API_URL') ?? '';
	const serviceRole = values.get('SERVICE_ROLE_KEY') ?? '';
	if (!apiUrl || !serviceRole) throw new Error('supabase status did not include the service role');
	return { apiUrl, serviceRole };
}

/**
 * Reads a local Edge Function secret for e2e tests. Environment variables win.
 * Otherwise the value comes from the file named by STOA_FUNCTIONS_ENV_FILE, or
 * from the sibling stoa-supabase checkout (STOA_SUPABASE_DIR, default ../stoa-supabase).
 * A missing file quietly yields an empty string. Values are never logged.
 */
export function functionSecret(name: string): string {
	if (process.env[name]) return process.env[name] ?? '';
	const override = process.env.STOA_FUNCTIONS_ENV_FILE;
	const candidates = override
		? [resolve(repoRoot, override)]
		: [resolve(supabaseCheckoutDir(), 'supabase/functions/.env')];
	for (const file of candidates) {
		try {
			if (!existsSync(file)) continue;
			const text = readFileSync(file, 'utf8');
			const line = text.split('\n').find((item) => item.startsWith(name + '='));
			if (line === undefined) continue;
			return line
				.slice(name.length + 1)
				.trim()
				.replace(/^"|"$/g, '');
		} catch {
			// Unreadable file: fall through to the quiet empty result.
		}
	}
	return '';
}

/** Pick the first real field and one of its subfields. Values are ids, not labels. */
export async function chooseField(page: Page): Promise<void> {
	const field = page.getByTestId('project-field');
	await expect.poll(async () => field.locator('option').count()).toBeGreaterThan(1);
	await field.selectOption({ index: 1 });
	const subfield = page.getByTestId('project-subfield');
	await expect(subfield).toBeVisible();
	await subfield.selectOption({ index: 1 });
}
