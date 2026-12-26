// apps/web/src/lib/publishing.spec.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	DEFAULT_LANGUAGE_CODE,
	LANGUAGE_OPTIONS,
	languageLabel,
	normalizeLanguageCode
} from '#lib/languages.ts';
import {
	DEFAULT_PUBLISHING_STATUS,
	artifactBasename,
	datasetPathForFilename,
	partitionPublishedArtifacts,
	publishArtifactFile,
	readPublishingStatus,
	sanitizeClientPath,
	sha256HexFromBytes
} from '#lib/publishing.ts';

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

afterEach(() => {
	vi.restoreAllMocks();
});

describe('language metadata helpers', () => {
	it('defaults to English and normalizes valid ISO 639-1 codes', () => {
		expect(DEFAULT_LANGUAGE_CODE).toBe('en');
		expect(LANGUAGE_OPTIONS[0]).toEqual({ code: 'en', label: 'English' });
		expect(normalizeLanguageCode(' ES ')).toBe('es');
		expect(normalizeLanguageCode('en-US')).toBeNull();
		expect(normalizeLanguageCode('')).toBeNull();
		expect(normalizeLanguageCode(null)).toBeNull();
	});

	it('resolves readable display names for curated and fallback codes', () => {
		expect(languageLabel('en')).toBe('English');
		expect(languageLabel('es')).toBe('Spanish');
		expect(languageLabel('ja')).toBe('Japanese');
		expect(languageLabel(null)).toBe('English');
		expect(languageLabel('invalid')).toBe('English');
	});
});

describe('publishing path and hash helpers', () => {
	it('accepts safe relative paths and rejects traversal or control characters', () => {
		expect(sanitizeClientPath('manuscript/manuscript.md')).toBe('manuscript/manuscript.md');
		expect(sanitizeClientPath('/datasets//counts.csv/')).toBe('datasets/counts.csv');
		expect(sanitizeClientPath('..\\etc\\passwd')).toBeNull();
		expect(sanitizeClientPath('a/../b.csv')).toBeNull();
		expect(sanitizeClientPath('a/./b.csv')).toBeNull();
		expect(sanitizeClientPath('bad\u0000name.csv')).toBeNull();
		expect(sanitizeClientPath('   ')).toBeNull();
		expect(sanitizeClientPath('a'.repeat(241))).toBeNull();
	});

	it('sanitizes researcher filenames into safe dataset and supplement paths', () => {
		expect(datasetPathForFilename('Field Counts (2026).csv')).toBe(
			'datasets/Field-Counts-2026.csv'
		);
		expect(datasetPathForFilename('C:\\fakepath\\table 1.tsv', 'supplement')).toBe(
			'supplements/table-1.tsv'
		);
		expect(datasetPathForFilename('...')).toBe('datasets/file.bin');
		expect(artifactBasename('datasets/river-readings.csv')).toBe('river-readings.csv');
		expect(artifactBasename('plain.md')).toBe('plain.md');
	});

	it('computes standard SHA-256 hex digest using Web Crypto', async () => {
		const bytes = new TextEncoder().encode('abc');
		const digest = await sha256HexFromBytes(bytes);
		expect(digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
	});
});

describe('publishing network client', () => {
	it('returns quiet defaults when publishing-status fails or is unavailable', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('not found', { status: 404 }));
		const status = await readPublishingStatus();
		expect(status).toEqual(DEFAULT_PUBLISHING_STATUS);
		expect(status.enabled).toBe(false);
	});

	it('parses enabled publishing status from Edge Function response', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					enabled: true,
					moderation_enabled: true,
					web_upload_max_bytes: 52_428_800,
					desktop_upload_max_bytes: 5_368_709_120,
					project_quota_bytes: 1_073_741_824
				}),
				{ status: 200, headers: { 'content-type': 'application/json' } }
			)
		);
		const status = await readPublishingStatus();
		expect(status).toEqual({
			enabled: true,
			moderation_enabled: true,
			web_upload_max_bytes: 52_428_800,
			desktop_upload_max_bytes: 5_368_709_120,
			project_quota_bytes: 1_073_741_824
		});
	});

	it('fails fast with too_large before calling fetch when file exceeds web limit', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const file = new Blob(['a'.repeat(2048)], { type: 'text/plain' });
		const result = await publishArtifactFile({
			projectId: 'aa444444-4444-4444-8444-444444444404',
			file,
			path: 'datasets/large.txt',
			kind: 'dataset',
			license: 'cc-by-4.0',
			languageCode: 'en',
			webUploadMaxBytes: 1024
		});
		expect(result).toEqual({ status: 'too_large', maxBytes: 1024 });
		expect(fetchSpy).not.toHaveBeenCalled();
	});
});

describe('partitionPublishedArtifacts', () => {
	const base = {
		project_id: '22222222-2222-4222-8222-222222222222',
		license: 'cc-by-4.0' as const,
		language_code: 'en',
		declared_mime: 'text/plain',
		takedown_state: 'live' as const,
		takedown_notice: null
	};

	it('shows the latest cumulative revision cleanly, hides identical carried-forward copies from earlier history, and keeps earlier versions and tombstones visible', () => {
		const rev2 = '2'.repeat(40);
		const rev3 = '3'.repeat(40);
		const revisions = [
			{ commit_hash: rev2, created_at: '2026-12-24T10:00:00Z' },
			{ commit_hash: rev3, created_at: '2026-12-25T10:00:00Z' }
		];
		const artifacts = [
			{
				...base,
				id: 'rev3-ms',
				commit_hash: rev3,
				path: 'manuscript/manuscript.md',
				oid: 'a'.repeat(64),
				size_bytes: 600,
				kind: 'manuscript' as const,
				created_at: '2026-12-25T10:00:00Z'
			},
			{
				...base,
				id: 'rev3-csv',
				commit_hash: rev3,
				path: 'datasets/readings.csv',
				oid: 'b'.repeat(64),
				size_bytes: 364,
				kind: 'dataset' as const,
				created_at: '2026-12-25T10:00:00Z'
			},
			{
				...base,
				id: 'rev2-ms',
				commit_hash: rev2,
				path: 'manuscript/manuscript.md',
				oid: '1'.repeat(64),
				size_bytes: 486,
				kind: 'manuscript' as const,
				created_at: '2026-12-24T10:00:00Z'
			},
			{
				...base,
				id: 'rev2-csv',
				commit_hash: rev2,
				path: 'datasets/readings.csv',
				oid: 'b'.repeat(64),
				size_bytes: 364,
				kind: 'dataset' as const,
				created_at: '2026-12-24T10:00:00Z'
			},
			{
				...base,
				id: 'rev2-tombstone',
				commit_hash: rev2,
				path: 'supplements/redacted.pdf',
				oid: 'c'.repeat(64),
				size_bytes: 256,
				kind: 'supplement' as const,
				takedown_state: 'taken_down' as const,
				takedown_notice: 'Removed after review.',
				created_at: '2026-12-24T10:00:00Z'
			}
		];

		const partitioned = partitionPublishedArtifacts(artifacts, revisions);
		expect(partitioned.current.map((item) => item.id)).toEqual([
			'rev3-ms',
			'rev3-csv',
			'rev2-tombstone'
		]);
		expect(partitioned.earlier.map((item) => item.id)).toEqual(['rev2-ms']);
	});
});
