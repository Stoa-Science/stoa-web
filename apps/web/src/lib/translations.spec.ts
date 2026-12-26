// apps/web/src/lib/translations.spec.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjectSummaryTranslation } from '@stoa/types';
import {
	computeSummarySha256,
	requestMachineSummaryTranslation,
	selectDisplayedSummary
} from '#lib/translations.ts';

vi.mock('$app/env/public', () => ({
	PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
	PUBLIC_SUPABASE_ANON_KEY: 'anon-test-key'
}));

vi.mock('#lib/supabase.ts', () => ({
	supabaseConfigured: true,
	supabaseUrl: 'https://example.supabase.co',
	supabase: {
		auth: {
			getSession: vi.fn(async () => ({
				data: { session: { access_token: 'jwt-test-token' } }
			}))
		}
	}
}));

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

function makeTranslation(
	overrides: Partial<ProjectSummaryTranslation> = {}
): ProjectSummaryTranslation {
	return {
		id: '22222222-2222-4222-8222-222222222222',
		project_id: PROJECT_ID,
		target_language: 'es',
		source_language: 'en',
		source_sha256: 'a'.repeat(64),
		translated_summary: 'Resumen en espanol sobre calidad del agua.',
		is_machine_translated: true,
		provider_label: 'Automated translation',
		created_at: '2026-12-25T18:00:00Z',
		updated_at: '2026-12-25T18:00:00Z',
		...overrides
	};
}

describe('computeSummarySha256', () => {
	it('trims whitespace consistently and returns null for empty summaries', async () => {
		const trimmed = await computeSummarySha256('Plain summary');
		const padded = await computeSummarySha256('  Plain summary\n');
		expect(trimmed).toMatch(/^[0-9a-f]{64}$/);
		expect(padded).toBe(trimmed);
		expect(await computeSummarySha256('   ')).toBeNull();
	});
});

describe('selectDisplayedSummary', () => {
	it('returns the original summary when active locale matches the project language', () => {
		const result = selectDisplayedSummary({
			summary: 'Original English summary.',
			sourceLanguage: 'en',
			sourceSha256: 'a'.repeat(64),
			activeLocale: 'en',
			translations: [makeTranslation()],
			showOriginal: false
		});

		expect(result.showingTranslation).toBe(false);
		expect(result.text).toBe('Original English summary.');
		expect(result.translation).toBeNull();
		expect(result.isStale).toBe(false);
	});

	it('returns the matching translated summary and flags staleness when source hash differs', () => {
		const fresh = selectDisplayedSummary({
			summary: 'Original English summary.',
			sourceLanguage: 'en',
			sourceSha256: 'a'.repeat(64),
			activeLocale: 'es',
			translations: [makeTranslation()],
			showOriginal: false
		});

		expect(fresh.showingTranslation).toBe(true);
		expect(fresh.text).toBe('Resumen en espanol sobre calidad del agua.');
		expect(fresh.isStale).toBe(false);
		expect(fresh.translation?.is_machine_translated).toBe(true);

		const stale = selectDisplayedSummary({
			summary: 'Updated English summary.',
			sourceLanguage: 'en',
			sourceSha256: 'b'.repeat(64),
			activeLocale: 'es',
			translations: [makeTranslation()],
			showOriginal: false
		});

		expect(stale.showingTranslation).toBe(true);
		expect(stale.isStale).toBe(true);
	});

	it('falls back to original summary while preserving toggle metadata when showOriginal is true', () => {
		const toggled = selectDisplayedSummary({
			summary: 'Original English summary.',
			sourceLanguage: 'en',
			sourceSha256: 'a'.repeat(64),
			activeLocale: 'es',
			translations: [makeTranslation()],
			showOriginal: true
		});

		expect(toggled.showingTranslation).toBe(false);
		expect(toggled.text).toBe('Original English summary.');
		expect(toggled.translation?.target_language).toBe('es');
		expect(toggled.targetLanguage).toBe('es');
	});

	it('returns original summary cleanly when no translation exists for the active locale', () => {
		const missing = selectDisplayedSummary({
			summary: 'Original English summary.',
			sourceLanguage: 'en',
			sourceSha256: 'a'.repeat(64),
			activeLocale: 'fr',
			translations: [makeTranslation({ target_language: 'es' })],
			showOriginal: false
		});

		expect(missing.showingTranslation).toBe(false);
		expect(missing.translation).toBeNull();
		expect(missing.text).toBe('Original English summary.');
	});
});

describe('requestMachineSummaryTranslation', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('returns not_configured when the Edge Function responds with 503', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response(JSON.stringify({ ok: false, error: 'translation_not_configured' }), {
						status: 503,
						headers: { 'content-type': 'application/json' }
					})
			)
		);

		const result = await requestMachineSummaryTranslation(PROJECT_ID, 'fr');
		expect(result).toEqual({ status: 'not_configured' });
	});

	it('returns the saved translation payload on success', async () => {
		const row = makeTranslation({
			target_language: 'fr',
			translated_summary: 'Resume en francais.'
		});
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response(JSON.stringify({ ok: true, cached: false, translation: row }), {
						status: 200,
						headers: { 'content-type': 'application/json' }
					})
			)
		);

		const result = await requestMachineSummaryTranslation(PROJECT_ID, 'fr');
		expect(result).toEqual({ status: 'generated', cached: false, translation: row });
	});
});
