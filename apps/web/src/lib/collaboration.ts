// apps/web/src/lib/collaboration.ts
import type {
	ContributorRole,
	ContributorStatus,
	Profile,
	Project,
	ProjectContributor,
	ProjectLicense,
	ProjectStatus,
	ResearcherCandidate,
	UserRole
} from '@stoa/types';
import { isProjectStatus } from '#lib/search.ts';
import { supabase } from '#lib/supabase.ts';

export const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
export const CONTRIBUTION_NOTE_MAX_LENGTH = 300;
export const RESEARCHER_SEARCH_MIN_LENGTH = 2;

const FORKABLE_STATUSES = new Set<ProjectStatus>([
	'active',
	'paused',
	'open_foundation',
	'completed'
]);

const RESEARCHER_ROLES = new Set<UserRole>(['researcher', 'moderator', 'admin']);

export type ForkResult =
	| { status: 'created'; projectId: string }
	| { status: 'sign_in' }
	| { status: 'orcid_required' }
	| { status: 'license_locked' }
	| { status: 'already_adopted' }
	| { status: 'self_adopt' }
	| { status: 'not_forkable' }
	| { status: 'error' };

export interface LineageSummary {
	id: string;
	title: string;
	status: ProjectStatus;
	owner_name: string | null;
	published_at: string | null;
}

export interface ContributorInviteWithProject extends ProjectContributor {
	project: {
		id: string;
		title: string;
		status: ProjectStatus;
		owner_name: string | null;
	};
}

/** Validate and normalize a 16-character ORCID iD, or return null when invalid. */
export function normalizeOrcidId(orcidId: string | null | undefined): string | null {
	if (typeof orcidId !== 'string') return null;
	const trimmed = orcidId.trim().toUpperCase();
	if (!ORCID_REGEX.test(trimmed)) return null;
	return trimmed;
}

/** Build a safe canonical ORCID profile URL only when the stored iD matches the standard format. */
export function orcidUrl(orcidId: string | null | undefined): string | null {
	const normalized = normalizeOrcidId(orcidId);
	return normalized ? `https://orcid.org/${normalized}` : null;
}

export function isResearcherRole(role: UserRole | null | undefined): boolean {
	return role != null && RESEARCHER_ROLES.has(role);
}

export function canForkProject(
	project: Pick<Project, 'status' | 'license' | 'published_at'> | null | undefined
): boolean {
	if (!project) return false;
	return (
		FORKABLE_STATUSES.has(project.status) && project.published_at != null && project.license != null
	);
}

export function canAdoptOpenFoundation(
	project:
		| Pick<Project, 'status' | 'license' | 'published_at' | 'owner_id' | 'successor_project_id'>
		| null
		| undefined,
	profile: Pick<Profile, 'id' | 'role'> | null | undefined
): boolean {
	if (!project || !profile) return false;
	if (!canForkProject(project)) return false;
	if (project.status !== 'open_foundation') return false;
	if (project.successor_project_id != null) return false;
	if (project.owner_id === profile.id) return false;
	return isResearcherRole(profile.role);
}

export function mapForkError(message: string): Exclude<ForkResult, { status: 'created' }> {
	const lower = message.toLowerCase();
	if (lower.includes('not authenticated')) return { status: 'sign_in' };
	if (lower.includes('orcid-verified') || lower.includes('orcid')) {
		return { status: 'orcid_required' };
	}
	if (lower.includes('cc-by-4.0') || lower.includes('cc by')) return { status: 'license_locked' };
	if (lower.includes('already has a successor') || lower.includes('already adopted')) {
		return { status: 'already_adopted' };
	}
	if (lower.includes('original project lead cannot adopt')) return { status: 'self_adopt' };
	if (
		lower.includes('cannot be forked') ||
		lower.includes('not open for adoption') ||
		lower.includes('missing an open license') ||
		lower.includes('not found')
	) {
		return { status: 'not_forkable' };
	}
	return { status: 'error' };
}

function asEmbeddedUser(
	value: unknown
): { full_name: string; affiliation: string | null; orcid_id: string | null } | null {
	const row = Array.isArray(value) ? value[0] : value;
	if (!row || typeof row !== 'object') return null;
	const record = row as Record<string, unknown>;
	if (typeof record.full_name !== 'string') return null;
	return {
		full_name: record.full_name,
		affiliation: typeof record.affiliation === 'string' ? record.affiliation : null,
		orcid_id: typeof record.orcid_id === 'string' ? record.orcid_id : null
	};
}

function isContributorRole(value: unknown): value is ContributorRole {
	return value === 'co_author' || value === 'contributor';
}

function isContributorStatus(value: unknown): value is ContributorStatus {
	return value === 'invited' || value === 'accepted' || value === 'declined';
}

function isUserRole(value: unknown): value is UserRole {
	return value === 'donor' || value === 'researcher' || value === 'moderator' || value === 'admin';
}

function asContributor(value: unknown): ProjectContributor | null {
	if (!value || typeof value !== 'object') return null;
	const row = value as Record<string, unknown>;
	if (
		typeof row.id !== 'string' ||
		typeof row.project_id !== 'string' ||
		typeof row.user_id !== 'string' ||
		typeof row.invited_by !== 'string' ||
		!isContributorRole(row.role) ||
		!isContributorStatus(row.status) ||
		typeof row.created_at !== 'string'
	) {
		return null;
	}
	const creditOrder =
		typeof row.credit_order === 'number' ? row.credit_order : Number(row.credit_order);
	if (!Number.isFinite(creditOrder)) return null;
	return {
		id: row.id,
		project_id: row.project_id,
		user_id: row.user_id,
		invited_by: row.invited_by,
		role: row.role,
		status: row.status,
		credit_order: creditOrder,
		contribution_note: typeof row.contribution_note === 'string' ? row.contribution_note : '',
		created_at: row.created_at,
		responded_at: typeof row.responded_at === 'string' ? row.responded_at : null,
		user: asEmbeddedUser(row.user)
	};
}

function asLineageSummary(value: unknown): LineageSummary | null {
	if (!value || typeof value !== 'object') return null;
	const row = value as Record<string, unknown>;
	if (
		typeof row.id !== 'string' ||
		typeof row.title !== 'string' ||
		typeof row.status !== 'string' ||
		!isProjectStatus(row.status)
	) {
		return null;
	}
	const owner = asEmbeddedUser(row.owner);
	return {
		id: row.id,
		title: row.title,
		status: row.status,
		owner_name: owner?.full_name ?? null,
		published_at: typeof row.published_at === 'string' ? row.published_at : null
	};
}

/** Fork a listed open project into a draft derivative study or adopt an open_foundation study. */
export async function forkProject(input: {
	sourceProjectId: string;
	title?: string;
	license?: ProjectLicense | null;
	adoptFoundation?: boolean;
}): Promise<ForkResult> {
	if (!supabase) return { status: 'error' };
	const { data: sessionData } = await supabase.auth.getSession();
	if (!sessionData.session) return { status: 'sign_in' };

	const cleanedTitle = input.title?.trim() ?? '';
	const { data, error } = await supabase.rpc('fork_project', {
		source_project_id: input.sourceProjectId,
		new_title: cleanedTitle.length > 0 ? cleanedTitle : null,
		new_license: input.license ?? null,
		adopt_foundation: input.adoptFoundation === true
	});
	if (error) {
		console.error(error.message);
		return mapForkError(error.message);
	}
	if (typeof data !== 'string' || data.length === 0) return { status: 'error' };
	return { status: 'created', projectId: data };
}

/** Read a single parent or successor project summary. Degrades quietly when missing or private. */
export async function getLineageProject(projectId: string): Promise<LineageSummary | null> {
	if (!supabase || !projectId) return null;
	const { data, error } = await supabase
		.from('projects')
		.select('id, title, status, published_at, owner:users(full_name)')
		.eq('id', projectId)
		.maybeSingle();
	if (error) {
		console.error(error.message);
		return null;
	}
	return asLineageSummary(data);
}

/** List public derivative studies forked from a project. Drafts and halted rows stay hidden. */
export async function listDerivativeProjects(sourceProjectId: string): Promise<LineageSummary[]> {
	if (!supabase || !sourceProjectId) return [];
	const { data, error } = await supabase
		.from('projects')
		.select('id, title, status, published_at, owner:users(full_name)')
		.eq('forked_from_project_id', sourceProjectId)
		.in('status', ['active', 'paused', 'open_foundation', 'completed'])
		.order('created_at', { ascending: false })
		.limit(50);
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).flatMap((row) => {
		const summary = asLineageSummary(row);
		return summary ? [summary] : [];
	});
}

/** Read contributors visible to the current viewer (accepted publicly; all rows for the lead). */
export async function listProjectContributors(projectId: string): Promise<ProjectContributor[]> {
	if (!supabase || !projectId) return [];
	const { data, error } = await supabase
		.from('project_contributors')
		.select(
			'id, project_id, user_id, invited_by, role, status, credit_order, contribution_note, created_at, responded_at, user:users!project_contributors_user_id_fkey(full_name, affiliation, orcid_id)'
		)
		.eq('project_id', projectId)
		.order('credit_order', { ascending: true })
		.order('created_at', { ascending: true });
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).flatMap((row) => {
		const item = asContributor(row);
		return item ? [item] : [];
	});
}

async function listUserContributionsByStatus(
	userId: string,
	status: 'invited' | 'accepted'
): Promise<ContributorInviteWithProject[]> {
	if (!supabase || !userId) return [];
	const { data, error } = await supabase
		.from('project_contributors')
		.select(
			'id, project_id, user_id, invited_by, role, status, credit_order, contribution_note, created_at, responded_at, project:projects(id, title, status, owner:users(full_name))'
		)
		.eq('user_id', userId)
		.eq('status', status)
		.order('created_at', { ascending: false });
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).flatMap((row) => {
		const contributor = asContributor(row);
		if (!contributor) return [];
		const projectRaw = Array.isArray(row.project) ? row.project[0] : row.project;
		const summary = asLineageSummary(projectRaw);
		if (!summary) return [];
		return [
			{
				...contributor,
				project: {
					id: summary.id,
					title: summary.title,
					status: summary.status,
					owner_name: summary.owner_name
				}
			}
		];
	});
}

export async function listMyContributorInvites(
	userId: string
): Promise<ContributorInviteWithProject[]> {
	return listUserContributionsByStatus(userId, 'invited');
}

export async function listMyCoAuthoredProjects(
	userId: string
): Promise<ContributorInviteWithProject[]> {
	return listUserContributionsByStatus(userId, 'accepted');
}

export async function searchResearchers(
	query: string,
	maxResults = 10
): Promise<ResearcherCandidate[]> {
	if (!supabase) return [];
	const cleaned = query.trim();
	if (cleaned.length < RESEARCHER_SEARCH_MIN_LENGTH) return [];
	const { data, error } = await supabase.rpc('search_researchers', {
		search_text: cleaned,
		max_results: maxResults
	});
	if (error) {
		console.error(error.message);
		return [];
	}
	if (!Array.isArray(data)) return [];
	return data.flatMap((row) => {
		if (!row || typeof row !== 'object') return [];
		const record = row as Record<string, unknown>;
		if (
			typeof record.id !== 'string' ||
			typeof record.full_name !== 'string' ||
			!isUserRole(record.role)
		) {
			return [];
		}
		return [
			{
				id: record.id,
				full_name: record.full_name,
				affiliation: typeof record.affiliation === 'string' ? record.affiliation : null,
				orcid_id: typeof record.orcid_id === 'string' ? record.orcid_id : null,
				role: record.role
			}
		];
	});
}

export async function inviteContributor(input: {
	projectId: string;
	userId: string;
	role: ContributorRole;
	creditOrder: number;
	contributionNote: string;
}): Promise<'invited' | 'duplicate' | 'forbidden' | 'error'> {
	if (!supabase) return 'error';
	const order = Math.min(500, Math.max(1, Math.trunc(input.creditOrder) || 1));
	const note = input.contributionNote.trim().slice(0, CONTRIBUTION_NOTE_MAX_LENGTH);
	const { data, error } = await supabase
		.from('project_contributors')
		.insert({
			project_id: input.projectId,
			user_id: input.userId,
			role: input.role,
			credit_order: order,
			contribution_note: note
		})
		.select('id');
	if (error) {
		console.error(error.message);
		if (error.code === '23505') return 'duplicate';
		if (error.code === '42501') return 'forbidden';
		return 'error';
	}
	return Array.isArray(data) && data.length > 0 ? 'invited' : 'error';
}

export async function respondToContributorInvite(
	contributorId: string,
	decision: 'accepted' | 'declined'
): Promise<'updated' | 'error'> {
	if (!supabase) return 'error';
	const { data, error } = await supabase
		.from('project_contributors')
		.update({ status: decision })
		.eq('id', contributorId)
		.select('id');
	if (error) {
		console.error(error.message);
		return 'error';
	}
	return Array.isArray(data) && data.length > 0 ? 'updated' : 'error';
}

export async function updateContributorCredit(
	contributorId: string,
	input: { role: ContributorRole; creditOrder: number; contributionNote: string }
): Promise<'updated' | 'error'> {
	if (!supabase) return 'error';
	const order = Math.min(500, Math.max(1, Math.trunc(input.creditOrder) || 1));
	const note = input.contributionNote.trim().slice(0, CONTRIBUTION_NOTE_MAX_LENGTH);
	const { data, error } = await supabase
		.from('project_contributors')
		.update({
			role: input.role,
			credit_order: order,
			contribution_note: note
		})
		.eq('id', contributorId)
		.select('id');
	if (error) {
		console.error(error.message);
		return 'error';
	}
	return Array.isArray(data) && data.length > 0 ? 'updated' : 'error';
}

export async function removeContributor(contributorId: string): Promise<'removed' | 'error'> {
	if (!supabase) return 'error';
	const { data, error } = await supabase
		.from('project_contributors')
		.delete()
		.eq('id', contributorId)
		.select('id');
	if (error) {
		console.error(error.message);
		return 'error';
	}
	return Array.isArray(data) && data.length > 0 ? 'removed' : 'error';
}
