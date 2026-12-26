// apps/web/src/lib/cache.spec.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListedProject } from '@stoa/types';

const store = new Map<string, unknown>();

vi.mock('idb-keyval', () => ({
	get: vi.fn(async (key: string) => store.get(key)),
	set: vi.fn(async (key: string, value: unknown) => {
		store.set(key, value);
	})
}));

import {
	readExploreCache,
	readManuscript,
	writeExploreCache,
	writeManuscript
} from '#lib/cache.ts';

function sampleProject(): ListedProject {
	return {
		id: '11111111-1111-4111-8111-111111111111',
		owner_id: '22222222-2222-4222-8222-222222222222',
		title: 'Coastal kelp monitoring',
		plain_english_summary: 'Seasonal kelp density surveys across tide pools.',
		technical_abstract: 'Transect counts across 12 intertidal stations.',
		field_id: '33333333-3333-4333-8333-333333333333',
		subfield_id: null,
		status: 'active',
		license: 'cc-by-4.0',
		language_code: 'en',
		published_at: '2026-12-01T00:00:00.000Z',
		repo_slug: 'coastal-kelp-monitoring',
		successor_project_id: null,
		forked_from_project_id: null,
		forked_from_commit_hash: null,
		osf_node_id: null,
		last_verified_at: '2026-12-10T00:00:00.000Z',
		created_at: '2026-11-20T00:00:00.000Z',
		field_slug: 'ecology',
		subfield_slug: null,
		hit_rank: 1,
		owner: { full_name: 'Dr. Rivera', affiliation: 'Marine Station' }
	};
}

beforeEach(() => {
	store.clear();
});

describe('explore cache', () => {
	it('strips live escrow and settlement fields before persisting to IndexedDB', async () => {
		const polluted = {
			...sampleProject(),
			escrow_balance_usdc: '90000000',
			escrow_contract_address: '0x1111111111111111111111111111111111111111',
			tx_hash: '0xabc',
			stripe_payout_id: 'po_test_1',
			stripe_event_id: 'evt_test_1',
			stripe_connect_account_id: 'acct_test_1'
		} as ListedProject & Record<string, unknown>;

		await writeExploreCache([polluted]);

		const cached = await readExploreCache();
		expect(cached).toHaveLength(1);
		const record = cached?.[0] as unknown as Record<string, unknown>;
		expect(record.title).toBe('Coastal kelp monitoring');
		expect('escrow_balance_usdc' in record).toBe(false);
		expect('escrow_contract_address' in record).toBe(false);
		expect('tx_hash' in record).toBe(false);
		expect('stripe_payout_id' in record).toBe(false);
		expect('stripe_event_id' in record).toBe(false);
		expect('stripe_connect_account_id' in record).toBe(false);
	});

	it('returns null when IndexedDB is empty, non-array, or contains invalid rows', async () => {
		expect(await readExploreCache()).toBeNull();

		store.set('stoa.explore.v4', { invalid: true });
		expect(await readExploreCache()).toBeNull();

		store.set('stoa.explore.v4', [sampleProject(), { id: 'missing-fields' }]);
		expect(await readExploreCache()).toBeNull();
	});
});

describe('manuscript cache', () => {
	it('isolates draft manuscripts by project id and defaults missing entries to empty string', async () => {
		expect(await readManuscript('proj-1')).toBe('');

		await writeManuscript('proj-1', '# Methods\nCount kelp fronds.');
		await writeManuscript('proj-2', '# Notes\nSecond study.');

		expect(await readManuscript('proj-1')).toBe('# Methods\nCount kelp fronds.');
		expect(await readManuscript('proj-2')).toBe('# Notes\nSecond study.');
	});
});
