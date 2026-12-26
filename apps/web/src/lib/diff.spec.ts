// apps/web/src/lib/diff.spec.ts
import { describe, expect, it } from 'vitest';
import type { PublishedArtifact } from '@stoa/types';
import type { LabeledRevision } from '#lib/revisions.ts';
import {
	computeLineDiff,
	decodeUtf8Text,
	diffRevisionManifests,
	isDiffableTextPath,
	MAX_DIFF_BYTES,
	pickDefaultRevisionPair
} from '#lib/diff.ts';

function makeArtifact(overrides: Partial<PublishedArtifact> = {}): PublishedArtifact {
	return {
		id: 'art-1',
		project_id: 'proj-1',
		commit_hash: 'commit-1',
		path: 'manuscript.md',
		oid: 'a'.repeat(64),
		size_bytes: 120,
		declared_mime: 'text/markdown',
		kind: 'manuscript',
		license: 'cc-by-4.0',
		language_code: 'en',
		takedown_state: 'live',
		takedown_notice: null,
		created_at: '2026-12-01T00:00:00Z',
		...overrides
	};
}

function makeRevision(index: number, commitHash: string): LabeledRevision {
	return {
		id: `rev-${index}`,
		project_id: 'proj-1',
		commit_hash: commitHash,
		parent_hash: index > 1 ? `commit-${index - 1}` : null,
		summary: `Step ${index}`,
		author_id: 'user-1',
		is_milestone: index === 2,
		created_at: `2026-12-0${index}T00:00:00Z`,
		label: `Revision ${index}: Step ${index}`
	};
}

describe('diffRevisionManifests', () => {
	it('classifies changed, added, removed, and unchanged artifacts and respects tombstones', () => {
		const artifacts: PublishedArtifact[] = [
			makeArtifact({
				id: 'm1',
				commit_hash: 'c1',
				path: 'manuscript.md',
				oid: '1'.repeat(64),
				size_bytes: 200
			}),
			makeArtifact({
				id: 'd1',
				commit_hash: 'c1',
				path: 'datasets/baseline.csv',
				kind: 'dataset',
				oid: '2'.repeat(64),
				size_bytes: 500
			}),
			makeArtifact({
				id: 'r1',
				commit_hash: 'c1',
				path: 'supplements/old.pdf',
				kind: 'supplement',
				oid: '3'.repeat(64),
				size_bytes: 900
			}),
			makeArtifact({
				id: 'm2',
				commit_hash: 'c2',
				path: 'manuscript.md',
				oid: '4'.repeat(64),
				size_bytes: 260
			}),
			makeArtifact({
				id: 'd2',
				commit_hash: 'c2',
				path: 'datasets/baseline.csv',
				kind: 'dataset',
				oid: '2'.repeat(64),
				size_bytes: 500
			}),
			makeArtifact({
				id: 't2',
				commit_hash: 'c2',
				path: 'datasets/moderated.csv',
				kind: 'dataset',
				oid: '5'.repeat(64),
				size_bytes: 180,
				takedown_state: 'under_review'
			}),
			makeArtifact({
				id: 'b2',
				commit_hash: 'c2',
				path: 'datasets/huge.csv',
				kind: 'dataset',
				oid: '6'.repeat(64),
				size_bytes: MAX_DIFF_BYTES + 1
			})
		];

		const result = diffRevisionManifests(artifacts, 'c1', 'c2');
		expect(result.summary).toEqual({
			added: 2,
			removed: 1,
			changed: 1,
			unchanged: 1,
			fromCount: 3,
			toCount: 4
		});

		const byPath = new Map(result.entries.map((entry) => [entry.path, entry]));
		expect(byPath.get('manuscript.md')?.status).toBe('changed');
		expect(byPath.get('manuscript.md')?.sizeDelta).toBe(60);
		expect(byPath.get('manuscript.md')?.inlineDiffEligibility).toBe('eligible');

		expect(byPath.get('datasets/baseline.csv')?.status).toBe('unchanged');
		expect(byPath.get('datasets/baseline.csv')?.inlineDiffEligibility).toBe('unchanged');

		expect(byPath.get('supplements/old.pdf')?.status).toBe('removed');
		expect(byPath.get('supplements/old.pdf')?.inlineDiffEligibility).toBe('binary_kind');

		expect(byPath.get('datasets/moderated.csv')?.available).toBe(false);
		expect(byPath.get('datasets/moderated.csv')?.inlineDiffEligibility).toBe('unavailable');

		expect(byPath.get('datasets/huge.csv')?.inlineDiffEligibility).toBe('too_large');
	});
});

describe('pickDefaultRevisionPair', () => {
	it('prefers the two latest revisions that contain published files', () => {
		const revisions = [makeRevision(1, 'c1'), makeRevision(2, 'c2'), makeRevision(3, 'c3')];
		const artifacts = [
			makeArtifact({ id: 'a1', commit_hash: 'c1' }),
			makeArtifact({ id: 'a3', commit_hash: 'c3' })
		];
		expect(pickDefaultRevisionPair(revisions, artifacts)).toEqual({
			fromHash: 'c1',
			toHash: 'c3'
		});
	});

	it('falls back to the latest two revisions when fewer than two have published files', () => {
		const revisions = [makeRevision(1, 'c1'), makeRevision(2, 'c2')];
		expect(pickDefaultRevisionPair(revisions, [makeArtifact({ commit_hash: 'c2' })])).toEqual({
			fromHash: 'c1',
			toHash: 'c2'
		});
		expect(pickDefaultRevisionPair([makeRevision(1, 'c1')], [])).toBeNull();
	});
});

describe('decodeUtf8Text and isDiffableTextPath', () => {
	it('accepts UTF-8 text and rejects NUL bytes, invalid UTF-8, and oversized payloads', () => {
		const encoded = new TextEncoder().encode('# Title\nSample row,42\n');
		expect(decodeUtf8Text(encoded)).toEqual({ ok: true, text: '# Title\nSample row,42\n' });
		expect(decodeUtf8Text(new Uint8Array([0x41, 0x00, 0x42]))).toEqual({
			ok: false,
			reason: 'binary'
		});
		expect(decodeUtf8Text(new Uint8Array([0xff, 0xfe, 0x01]))).toEqual({
			ok: false,
			reason: 'binary'
		});
		expect(decodeUtf8Text(new Uint8Array(10), 4)).toEqual({ ok: false, reason: 'too_large' });
	});

	it('identifies diffable text formats cleanly', () => {
		expect(isDiffableTextPath('manuscript.md', 'manuscript')).toBe(true);
		expect(isDiffableTextPath('datasets/field.csv', 'dataset')).toBe(true);
		expect(isDiffableTextPath('datasets/image.png', 'dataset')).toBe(false);
		expect(isDiffableTextPath('datasets/archive.tar.gz', 'dataset')).toBe(false);
	});
});

describe('computeLineDiff', () => {
	it('computes accurate hunks with line numbers and normalizes CRLF', () => {
		const before = [
			'# Field Notes',
			'',
			'Site A: 12.1 C',
			'Site B: 14.3 C',
			'Site C: 11.8 C',
			'Site D: 10.2 C',
			'Site E: 9.9 C',
			'Site F: 8.4 C',
			'Site G: 7.5 C',
			'Conclusion: baseline complete.'
		].join('\r\n');
		const after = [
			'# Field Notes',
			'',
			'Site A: 12.1 C',
			'Site B: 14.7 C (recalibrated)',
			'Site C: 11.8 C',
			'Site D: 10.2 C',
			'Site E: 9.9 C',
			'Site F: 8.4 C',
			'Site G: 7.5 C',
			'Site H: 7.1 C',
			'Conclusion: baseline complete.'
		].join('\n');

		const diff = computeLineDiff(before, after, { contextLines: 1 });
		expect(diff.status).toBe('ready');
		if (diff.status !== 'ready') return;
		expect(diff.identical).toBe(false);
		expect(diff.additions).toBe(2);
		expect(diff.deletions).toBe(1);
		expect(diff.hunks.length).toBe(2);
		expect(diff.hunks[0]?.lines.map((line) => [line.kind, line.text])).toEqual([
			['context', 'Site A: 12.1 C'],
			['remove', 'Site B: 14.3 C'],
			['add', 'Site B: 14.7 C (recalibrated)'],
			['context', 'Site C: 11.8 C']
		]);
		expect(diff.hunks[1]?.lines.map((line) => [line.kind, line.text])).toEqual([
			['context', 'Site G: 7.5 C'],
			['add', 'Site H: 7.1 C'],
			['context', 'Conclusion: baseline complete.']
		]);
	});

	it('handles identical inputs, pure additions, pure deletions, and caps safely', () => {
		const same = computeLineDiff('alpha\nbeta\n', 'alpha\r\nbeta\r\n');
		expect(same).toEqual({
			status: 'ready',
			identical: true,
			additions: 0,
			deletions: 0,
			hunks: []
		});

		const addedOnly = computeLineDiff('', 'line 1\nline 2\n');
		expect(addedOnly.status).toBe('ready');
		if (addedOnly.status === 'ready') {
			expect(addedOnly.additions).toBe(2);
			expect(addedOnly.deletions).toBe(0);
		}

		const swapped = computeLineDiff('a\nb\nc\n', 'b\na\nc\n');
		expect(swapped.status).toBe('ready');
		if (swapped.status === 'ready') {
			expect(swapped.additions).toBe(1);
			expect(swapped.deletions).toBe(1);
		}

		const tooLarge = computeLineDiff('a\n'.repeat(10), 'b\n'.repeat(10), { maxLines: 5 });
		expect(tooLarge).toEqual({ status: 'too_large' });

		const tooComplex = computeLineDiff('a\nb\nc\nd\n', 'w\nx\ny\nz\n', { maxEditDistance: 2 });
		expect(tooComplex).toEqual({ status: 'too_complex' });
	});
});
