// apps/web/src/lib/search.ts
import type { ProjectStatus } from '@stoa/types';

export const SEARCH_PAGE_SIZE = 20;
export const SEARCH_PAGE_LIMIT = 50;
export const SEARCH_QUERY_MAX_LENGTH = 200;
export const SEARCH_DEBOUNCE_MS = 300;

export interface SearchCursor {
	hit_rank: number;
	created_at: string;
	id: string;
}

export interface SearchProjectsArgs {
	search_text: string | null;
	filter_field_slug: string | null;
	filter_subfield_slug: string | null;
	status_filter: ProjectStatus | null;
	page_rank: number | null;
	page_before: string | null;
	page_before_id: string | null;
	page_size: number;
	filter_language_code: string | null;
}

/** Trim and cap a typed query before it is sent. */
export function clampSearchQuery(value: string): string {
	return value.trim().slice(0, SEARCH_QUERY_MAX_LENGTH);
}

export function clampPageSize(value: number): number {
	if (!Number.isFinite(value)) return SEARCH_PAGE_SIZE;
	return Math.min(SEARCH_PAGE_LIMIT, Math.max(1, Math.trunc(value)));
}

export function isProjectStatus(value: string): value is ProjectStatus {
	switch (value) {
		case 'draft':
		case 'active':
		case 'paused':
		case 'open_foundation':
		case 'halted':
		case 'completed':
			return true;
		default:
			return false;
	}
}

/** Listed projects are the only ones porch search will return. */
export function isListedStatus(status: ProjectStatus): boolean {
	switch (status) {
		case 'active':
		case 'paused':
		case 'open_foundation':
		case 'completed':
			return true;
		case 'draft':
		case 'halted':
			return false;
		default: {
			const neverStatus: never = status;
			return neverStatus;
		}
	}
}

export function searchStatusArgument(value: string): ProjectStatus | null {
	if (!isProjectStatus(value)) return null;
	return value;
}

export function buildSearchArgs(input: {
	query: string;
	fieldSlug: string;
	subfieldSlug: string;
	status: string;
	languageCode?: string;
	cursor: SearchCursor | null;
	pageSize: number;
}): SearchProjectsArgs {
	const query = clampSearchQuery(input.query);
	const fieldSlug = input.fieldSlug.trim();
	const subfieldSlug = input.subfieldSlug.trim();
	const languageCode = (input.languageCode ?? '').trim().toLowerCase();
	return {
		search_text: query.length > 0 ? query : null,
		filter_field_slug: fieldSlug.length > 0 ? fieldSlug : null,
		filter_subfield_slug: subfieldSlug.length > 0 ? subfieldSlug : null,
		status_filter: searchStatusArgument(input.status),
		page_rank: input.cursor ? input.cursor.hit_rank : null,
		page_before: input.cursor ? input.cursor.created_at : null,
		page_before_id: input.cursor ? input.cursor.id : null,
		page_size: clampPageSize(input.pageSize),
		filter_language_code: languageCode.length > 0 ? languageCode : null
	};
}

export function sliceSearchPage<T extends SearchCursor>(
	rows: T[],
	pageSize: number
): { visible: T[]; nextCursor: SearchCursor | null } {
	const size = clampPageSize(pageSize);
	const hasMore = rows.length > size;
	const visible = hasMore ? rows.slice(0, size) : rows.slice();
	const last = visible.at(-1);
	if (!hasMore || !last) return { visible, nextCursor: null };
	return {
		visible,
		nextCursor: { hit_rank: last.hit_rank, created_at: last.created_at, id: last.id }
	};
}

/** Coalesce keystrokes so Explore does not query on every character. */
export function createDebouncedInput(waitMs: number, onFire: (value: string) => void) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return {
		push(value: string) {
			clearTimeout(timer);
			const next = clampSearchQuery(value);
			timer = setTimeout(() => onFire(next), waitMs);
		},
		cancel() {
			clearTimeout(timer);
			timer = undefined;
		}
	};
}
