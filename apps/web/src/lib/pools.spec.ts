// apps/web/src/lib/pools.spec.ts
import { describe, expect, it } from 'vitest';
import { mapPoolVoteError, selectInitialFieldSlug } from '#lib/pools.ts';

describe('field pool helpers', () => {
	it('picks the requested field slug when valid and falls back to the first pool otherwise', () => {
		const summaries = [{ field_slug: 'environmental-science' }, { field_slug: 'computer-science' }];
		expect(selectInitialFieldSlug(summaries, 'computer-science')).toBe('computer-science');
		expect(selectInitialFieldSlug(summaries, ' COMPUTER-SCIENCE ')).toBe('computer-science');
		expect(selectInitialFieldSlug(summaries, 'unknown-slug')).toBe('environmental-science');
		expect(selectInitialFieldSlug(summaries, null)).toBe('environmental-science');
		expect(selectInitialFieldSlug([], 'computer-science')).toBe('');
	});

	it('maps database advisory voting errors into typed outcomes', () => {
		expect(mapPoolVoteError('not authenticated')).toEqual({ status: 'sign_in' });
		expect(mapPoolVoteError('this advisory voting cycle is closed')).toEqual({
			status: 'cycle_closed'
		});
		expect(mapPoolVoteError('project leads cannot vote for their own project')).toEqual({
			status: 'self_vote'
		});
		expect(mapPoolVoteError('co-authors cannot vote for their own project')).toEqual({
			status: 'coauthor_vote'
		});
		expect(mapPoolVoteError('project is not eligible for advisory field-pool voting')).toEqual({
			status: 'not_eligible'
		});
		expect(mapPoolVoteError('project does not belong to this field pool')).toEqual({
			status: 'not_eligible'
		});
		expect(mapPoolVoteError('unknown failure')).toEqual({ status: 'error' });
	});
});
