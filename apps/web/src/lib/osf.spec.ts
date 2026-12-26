// apps/web/src/lib/osf.spec.ts
import { describe, expect, it } from 'vitest';
import { buildOsfNodeUrl, parseOsfIntent, parseOsfNodeInput, planOsfFileSync } from '#lib/osf.ts';

describe('parseOsfIntent', () => {
	it('reads a stored import intent and rejects a partial one', () => {
		expect(parseOsfIntent('{"state":"abc","projectId":"project-1"}')).toEqual({
			state: 'abc',
			projectId: 'project-1'
		});
		expect(parseOsfIntent('{"state":"abc"}')).toBeNull();
		expect(parseOsfIntent('not-json')).toBeNull();
		expect(parseOsfIntent(null)).toBeNull();
	});
});

describe('OSF node URL helpers', () => {
	it('parses public OSF project URLs and IDs while rejecting unsafe or reserved routes', () => {
		expect(parseOsfNodeInput('b9m3k')).toBe('b9m3k');
		expect(parseOsfNodeInput('https://osf.io/b9m3k/')).toBe('b9m3k');
		expect(parseOsfNodeInput('https://www.osf.io/b9m3k/files/osfstorage')).toBe('b9m3k');
		expect(parseOsfNodeInput('osf.io/b9m3k')).toBe('b9m3k');
		expect(parseOsfNodeInput('https://api.osf.io/v2/nodes/b9m3k/')).toBe('b9m3k');
		expect(parseOsfNodeInput('https://osf.io/settings/applications/')).toBeNull();
		expect(parseOsfNodeInput('https://osf.io/settings/developer-apps')).toBeNull();
		expect(parseOsfNodeInput('https://evil.example/b9m3k')).toBeNull();
		expect(parseOsfNodeInput('../secret')).toBeNull();
	});

	it('builds canonical https://osf.io/<id>/ links safely', () => {
		expect(buildOsfNodeUrl('b9m3k')).toBe('https://osf.io/b9m3k/');
		expect(buildOsfNodeUrl('../evil')).toBeNull();
		expect(buildOsfNodeUrl('javascript:alert(1)')).toBeNull();
		expect(buildOsfNodeUrl(null)).toBeNull();
	});
});

describe('planOsfFileSync', () => {
	it('splits files into inserts, changed column-only updates, and stale deletes while ignoring equivalent UTC timestamps', () => {
		const plan = planOsfFileSync(
			[
				{
					id: 'row-same',
					osf_file_id: 'f1',
					name: 'readme.txt',
					path: '/readme.txt',
					size_bytes: 100,
					modified_at: '2026-12-25T20:42:04.054+00:00'
				},
				{
					id: 'row-changed',
					osf_file_id: 'f2',
					name: 'counts.csv',
					path: '/counts.csv',
					size_bytes: 500,
					modified_at: '2026-12-20T00:00:00+00:00'
				},
				{
					id: 'row-stale',
					osf_file_id: 'f-old',
					name: 'old.csv',
					path: '/old.csv',
					size_bytes: 50,
					modified_at: null
				}
			],
			[
				{
					osf_file_id: 'f1',
					name: 'readme.txt',
					path: '/readme.txt',
					size_bytes: 100,
					modified_at: '2026-12-25T20:42:04.054Z'
				},
				{
					osf_file_id: 'f2',
					name: 'counts.csv',
					path: '/data/counts.csv',
					size_bytes: 750,
					modified_at: '2026-12-25T21:00:00.000Z'
				},
				{
					osf_file_id: 'f3',
					name: 'new.csv',
					path: '/new.csv',
					size_bytes: 200,
					modified_at: null
				},
				{
					osf_file_id: 'f3',
					name: 'new.csv',
					path: '/new.csv',
					size_bytes: 250,
					modified_at: null
				}
			]
		);

		expect(plan.toInsert).toEqual([
			{
				osf_file_id: 'f3',
				name: 'new.csv',
				path: '/new.csv',
				size_bytes: 250,
				modified_at: null
			}
		]);
		expect(plan.toUpdate).toEqual([
			{
				id: 'row-changed',
				patch: {
					name: 'counts.csv',
					path: '/data/counts.csv',
					size_bytes: 750,
					modified_at: '2026-12-25T21:00:00.000Z'
				}
			}
		]);
		expect(plan.toDeleteIds).toEqual(['row-stale']);
	});
});
