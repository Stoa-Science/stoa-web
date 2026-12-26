// apps/web/src/lib/search.spec.ts
import { describe, expect, it, vi } from 'vitest';
import {
	SEARCH_DEBOUNCE_MS,
	SEARCH_PAGE_SIZE,
	buildSearchArgs,
	createDebouncedInput,
	isListedStatus,
	sliceSearchPage
} from '#lib/search.ts';

describe('porch search arguments', () => {
	it('caps the query and keeps an invalid status so the server can reject it', () => {
		const args = buildSearchArgs({
			query: `  ${'river '.repeat(80)}`,
			fieldSlug: ' computer-science ',
			subfieldSlug: '',
			status: 'halted',
			cursor: null,
			pageSize: 500
		});
		expect(args.search_text?.length).toBeLessThanOrEqual(200);
		expect(args.search_text?.startsWith('river')).toBe(true);
		expect(args.filter_field_slug).toBe('computer-science');
		expect(args.filter_subfield_slug).toBeNull();
		expect(args.status_filter).toBe('halted');
		expect(args.filter_language_code).toBeNull();
		expect(args.page_size).toBe(50);
		expect(isListedStatus('halted')).toBe(false);
		expect(isListedStatus('active')).toBe(true);
	});

	it('sends a keyset cursor and does not turn a blank query into a match-all token', () => {
		const args = buildSearchArgs({
			query: '   ',
			fieldSlug: '',
			subfieldSlug: 'surgery',
			status: 'nope',
			languageCode: ' PT ',
			cursor: {
				hit_rank: 0.25,
				created_at: '2026-04-04T00:00:00Z',
				id: 'aa444444-4444-4444-8444-444444444404'
			},
			pageSize: SEARCH_PAGE_SIZE
		});
		expect(args.search_text).toBeNull();
		expect(args.status_filter).toBeNull();
		expect(args.filter_language_code).toBe('pt');
		expect(args.page_rank).toBe(0.25);
		expect(args.page_before).toBe('2026-04-04T00:00:00Z');
		expect(args.page_before_id).toBe('aa444444-4444-4444-8444-444444444404');
		expect(args.page_size).toBe(SEARCH_PAGE_SIZE);
	});

	it('drops the extra row and keeps its cursor', () => {
		const rows = [
			{ hit_rank: 1, created_at: '2026-04-04T00:00:00Z', id: 'a' },
			{ hit_rank: 0, created_at: '2026-04-03T00:00:00Z', id: 'b' }
		];
		const page = sliceSearchPage(rows, 1);
		expect(page.visible.map((row) => row.id)).toEqual(['a']);
		expect(page.nextCursor).toEqual({
			hit_rank: 1,
			created_at: '2026-04-04T00:00:00Z',
			id: 'a'
		});
		expect(sliceSearchPage(rows.slice(0, 1), 1).nextCursor).toBeNull();
	});

	it('waits out a burst of keystrokes', () => {
		vi.useFakeTimers();
		const seen: string[] = [];
		const input = createDebouncedInput(SEARCH_DEBOUNCE_MS, (value) => seen.push(value));
		input.push('  riv');
		input.push(' river ');
		expect(seen).toEqual([]);
		vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1);
		expect(seen).toEqual([]);
		vi.advanceTimersByTime(1);
		expect(seen).toEqual(['river']);
		input.cancel();
		vi.useRealTimers();
	});
});
