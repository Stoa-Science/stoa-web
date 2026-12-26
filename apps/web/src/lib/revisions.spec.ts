// apps/web/src/lib/revisions.spec.ts
import { describe, expect, it } from 'vitest';
import type { ProjectRevision, ReviewThread } from '@stoa/types';
import {
	groupReviewThreads,
	labelForHash,
	labelRevisions,
	revisionLabelsByHash
} from '#lib/revisions.ts';

function revision(overrides: Partial<ProjectRevision>): ProjectRevision {
	return {
		id: 'rev-1',
		project_id: 'project-1',
		commit_hash: 'a'.repeat(40),
		parent_hash: null,
		summary: 'Point counts',
		author_id: 'user-1',
		is_milestone: false,
		created_at: '2026-11-01T00:00:00.000Z',
		...overrides
	};
}

describe('labelRevisions', () => {
	it('hides the commit hash behind a numbered label', () => {
		const hash = 'abc123def456abc123def456abc123def456abcd';
		const [labeled] = labelRevisions([revision({ commit_hash: hash, summary: 'Point counts' })]);
		expect(labeled.label).toBe('Revision 1: Point counts');
		expect(labeled.label.includes(hash)).toBe(false);
	});

	it('numbers revisions in time order and marks a milestone', () => {
		const labeled = labelRevisions([
			revision({
				id: 'b',
				summary: 'Second pass',
				created_at: '2026-11-02T00:00:00.000Z',
				is_milestone: true,
				commit_hash: 'b'.repeat(40)
			}),
			revision({ id: 'a', summary: 'First pass', created_at: '2026-11-01T00:00:00.000Z' })
		]);
		expect(labeled.map((item) => item.label)).toEqual([
			'Revision 1: First pass',
			'Revision 2: Second pass'
		]);
		expect(labeled[1]?.is_milestone).toBe(true);
		expect(labelForHash(labeled, 'b'.repeat(40))).toBe('Revision 2: Second pass');
		expect(labelForHash(labeled, 'c'.repeat(40))).toBe('A revision');
		expect(revisionLabelsByHash(labeled)['b'.repeat(40)]).toBe('Revision 2: Second pass');
	});

	it('groups root review notes and replies in a single pass', () => {
		const root: ReviewThread = {
			id: 'root-1',
			project_id: 'project-1',
			parent_id: null,
			commit_hash: 'a'.repeat(40),
			author_id: 'u1',
			category: 'question',
			body: 'Question',
			status: 'open',
			created_at: '2026-11-01T00:00:00.000Z',
			author: { full_name: 'Reader' }
		};
		const reply: ReviewThread = {
			...root,
			id: 'reply-1',
			parent_id: 'root-1',
			commit_hash: null,
			body: 'Answer'
		};
		const grouped = groupReviewThreads([root, reply]);
		expect(grouped.roots.map((item) => item.id)).toEqual(['root-1']);
		expect(grouped.repliesByParent['root-1']?.map((item) => item.id)).toEqual(['reply-1']);
	});
});
