// apps/web/src/lib/collaboration.spec.ts
import { describe, expect, it } from 'vitest';
import {
	canAdoptOpenFoundation,
	canForkProject,
	isResearcherRole,
	mapForkError,
	orcidUrl
} from '#lib/collaboration.ts';

describe('orcidUrl', () => {
	it('builds canonical https URLs for valid ORCID iDs and normalizes trailing X', () => {
		expect(orcidUrl('0000-0002-1825-0097')).toBe('https://orcid.org/0000-0002-1825-0097');
		expect(orcidUrl(' 0000-0001-5109-370x ')).toBe('https://orcid.org/0000-0001-5109-370X');
	});

	it('rejects empty, malformed, or URL-injection ORCID values', () => {
		expect(orcidUrl(null)).toBeNull();
		expect(orcidUrl('')).toBeNull();
		expect(orcidUrl('https://orcid.org/0000-0002-1825-0097')).toBeNull();
		expect(orcidUrl('javascript:alert(1)')).toBeNull();
		expect(orcidUrl('0000-0002-1825-0097/evil')).toBeNull();
	});
});

describe('fork and open foundation eligibility', () => {
	const openStudy = {
		status: 'open_foundation' as const,
		license: 'cc-by-4.0' as const,
		published_at: '2026-12-20T00:00:00Z',
		owner_id: 'lead-1',
		successor_project_id: null
	};

	it('allows forking listed open projects and blocks drafts or halted studies', () => {
		expect(canForkProject(openStudy)).toBe(true);
		expect(canForkProject({ ...openStudy, status: 'active' })).toBe(true);
		expect(canForkProject({ ...openStudy, status: 'draft' })).toBe(false);
		expect(canForkProject({ ...openStudy, status: 'halted' })).toBe(false);
		expect(canForkProject({ ...openStudy, license: null })).toBe(false);
		expect(canForkProject({ ...openStudy, published_at: null })).toBe(false);
	});

	it('requires an ORCID-verified researcher other than the original lead to adopt', () => {
		expect(isResearcherRole('donor')).toBe(false);
		expect(isResearcherRole('researcher')).toBe(true);
		expect(isResearcherRole('moderator')).toBe(true);
		expect(isResearcherRole('admin')).toBe(true);

		expect(canAdoptOpenFoundation(openStudy, { id: 'other-1', role: 'researcher' })).toBe(true);
		expect(canAdoptOpenFoundation(openStudy, { id: 'other-1', role: 'donor' })).toBe(false);
		expect(canAdoptOpenFoundation(openStudy, { id: 'lead-1', role: 'researcher' })).toBe(false);
		expect(
			canAdoptOpenFoundation(
				{ ...openStudy, successor_project_id: 'succ-1' },
				{ id: 'other-1', role: 'researcher' }
			)
		).toBe(false);
		expect(
			canAdoptOpenFoundation(
				{ ...openStudy, status: 'active' },
				{ id: 'other-1', role: 'researcher' }
			)
		).toBe(false);
	});

	it('maps database fork_project error strings into typed results', () => {
		expect(
			mapForkError('adopting an open foundation requires an ORCID-verified researcher')
		).toEqual({ status: 'orcid_required' });
		expect(mapForkError('CC-BY-4.0 derivatives must remain CC-BY-4.0')).toEqual({
			status: 'license_locked'
		});
		expect(mapForkError('open foundation already has a successor project')).toEqual({
			status: 'already_adopted'
		});
		expect(
			mapForkError('the original project lead cannot adopt their own open foundation')
		).toEqual({ status: 'self_adopt' });
		expect(mapForkError('not authenticated')).toEqual({ status: 'sign_in' });
		expect(mapForkError('project cannot be forked')).toEqual({ status: 'not_forkable' });
		expect(mapForkError('unexpected error')).toEqual({ status: 'error' });
	});
});
