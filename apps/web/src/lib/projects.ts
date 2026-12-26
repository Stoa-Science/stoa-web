// apps/web/src/lib/projects.ts
import {
	isLanguageCode,
	isProjectLicense,
	PROJECT_SELECT_COLUMNS,
	type ActivityHeartbeat,
	type OsfFile,
	type OsfImportedFile,
	type Payout,
	type Profile,
	type ListedProject,
	type Project,
	type ProjectDraftInput,
	type ProjectRevision,
	type ProjectWithOwner,
	type TaxonomyNode,
	type ReviewDraftInput,
	type ReviewReplyInput,
	type ReviewThread,
	type Tranche
} from '@stoa/types';
import {
	SEARCH_PAGE_SIZE,
	buildSearchArgs,
	isProjectStatus,
	sliceSearchPage,
	type SearchCursor
} from '#lib/search.ts';
import { planOsfFileSync, type ExistingOsfFileRow } from '#lib/osf.ts';
import { isTaxonomyLevel } from '#lib/taxonomy.ts';
import { supabase } from '#lib/supabase.ts';

function requireClient() {
	if (!supabase) throw new Error('missing-supabase');
	return supabase;
}

function fail(error: { message: string } | null, fallback: string): void {
	if (!error) return;
	console.error(error.message);
	throw new Error(fallback);
}

function asOwner(value: unknown): ProjectWithOwner['owner'] {
	if (!value || typeof value !== 'object') return null;
	const row = value as {
		full_name?: string;
		affiliation?: string | null;
		orcid_id?: string | null;
	};
	if (typeof row.full_name !== 'string') return null;
	return {
		full_name: row.full_name,
		affiliation: row.affiliation ?? null,
		orcid_id: typeof row.orcid_id === 'string' ? row.orcid_id : null
	};
}

function asRank(value: unknown): number | null {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string' && value.trim() !== '') {
		const rank = Number(value);
		return Number.isFinite(rank) ? rank : null;
	}
	return null;
}

function asTaxonomyNode(value: unknown): TaxonomyNode | null {
	if (!value || typeof value !== 'object') return null;
	const row = value as Record<string, unknown>;
	if (typeof row.id !== 'string' || typeof row.slug !== 'string') return null;
	if (typeof row.level !== 'string' || !isTaxonomyLevel(row.level)) return null;
	if (typeof row.scheme !== 'string' || typeof row.external_id !== 'string') return null;
	const sortOrder = typeof row.sort_order === 'number' ? row.sort_order : Number(row.sort_order);
	if (!Number.isFinite(sortOrder)) return null;
	return {
		id: row.id,
		slug: row.slug,
		parent_id: typeof row.parent_id === 'string' ? row.parent_id : null,
		level: row.level,
		scheme: row.scheme,
		external_id: row.external_id,
		sort_order: sortOrder
	};
}

function asListedProject(value: unknown): ListedProject | null {
	if (!value || typeof value !== 'object') return null;
	const row = value as Record<string, unknown>;
	if (typeof row.id !== 'string' || typeof row.owner_id !== 'string') return null;
	if (typeof row.title !== 'string' || typeof row.field_id !== 'string') return null;
	if (typeof row.field_slug !== 'string' || typeof row.status !== 'string') return null;
	if (!isProjectStatus(row.status)) return null;
	if (typeof row.repo_slug !== 'string' || typeof row.created_at !== 'string') return null;
	if (typeof row.last_verified_at !== 'string') return null;
	const hitRank = asRank(row.hit_rank);
	if (hitRank == null) return null;
	const ownerName = typeof row.owner_name === 'string' ? row.owner_name : '';
	return {
		id: row.id,
		owner_id: row.owner_id,
		title: row.title,
		plain_english_summary:
			typeof row.plain_english_summary === 'string' ? row.plain_english_summary : '',
		technical_abstract: typeof row.technical_abstract === 'string' ? row.technical_abstract : '',
		field_id: row.field_id,
		subfield_id: typeof row.subfield_id === 'string' ? row.subfield_id : null,
		status: row.status,
		license: isProjectLicense(row.license) ? row.license : null,
		language_code: isLanguageCode(row.language_code) ? row.language_code : 'en',
		published_at: typeof row.published_at === 'string' ? row.published_at : null,
		repo_slug: row.repo_slug,
		successor_project_id:
			typeof row.successor_project_id === 'string' ? row.successor_project_id : null,
		forked_from_project_id:
			typeof row.forked_from_project_id === 'string' ? row.forked_from_project_id : null,
		forked_from_commit_hash:
			typeof row.forked_from_commit_hash === 'string' ? row.forked_from_commit_hash : null,
		osf_node_id: typeof row.osf_node_id === 'string' ? row.osf_node_id : null,
		last_verified_at: row.last_verified_at,
		created_at: row.created_at,
		field_slug: row.field_slug,
		subfield_slug: typeof row.subfield_slug === 'string' ? row.subfield_slug : null,
		hit_rank: hitRank,
		owner:
			ownerName === ''
				? null
				: {
						full_name: ownerName,
						affiliation: typeof row.owner_affiliation === 'string' ? row.owner_affiliation : null
					}
	};
}

export interface SearchPage {
	projects: ListedProject[];
	nextCursor: SearchCursor | null;
}

/** Public field list. Labels are applied in the browser from the slug. */
export async function listTaxonomy(fallback: string): Promise<TaxonomyNode[]> {
	const client = requireClient();
	const { data, error } = await client
		.from('taxonomy_nodes')
		.select('id, slug, parent_id, level, scheme, external_id, sort_order')
		.order('sort_order', { ascending: true })
		.limit(1000);
	fail(error, fallback);
	return (data ?? []).flatMap((row) => {
		const node = asTaxonomyNode(row);
		return node ? [node] : [];
	});
}

/** Listed porch search. One extra row tells the caller whether another page exists. */
export async function searchListedProjects(
	input: {
		query: string;
		fieldSlug: string;
		subfieldSlug: string;
		status: string;
		languageCode?: string;
		cursor: SearchCursor | null;
	},
	fallback: string
): Promise<SearchPage> {
	const client = requireClient();
	const args = buildSearchArgs({ ...input, pageSize: SEARCH_PAGE_SIZE + 1 });
	const { data, error } = await client.rpc('search_projects', args);
	fail(error, fallback);
	const rows = (Array.isArray(data) ? data : []).flatMap((row) => {
		const project = asListedProject(row);
		return project ? [project] : [];
	});
	const page = sliceSearchPage(rows, SEARCH_PAGE_SIZE);
	return { projects: page.visible, nextCursor: page.nextCursor };
}

export async function listMyProjects(ownerId: string, fallback: string): Promise<Project[]> {
	if (!ownerId) return [];
	const client = requireClient();
	const { data, error } = await client
		.from('projects')
		.select(PROJECT_SELECT_COLUMNS)
		.eq('owner_id', ownerId)
		.order('created_at', { ascending: false });
	fail(error, fallback);
	return (data ?? []) as Project[];
}

export async function getProject(id: string, fallback: string): Promise<ProjectWithOwner> {
	const client = requireClient();
	const { data, error } = await client
		.from('projects')
		.select(`${PROJECT_SELECT_COLUMNS}, owner:users(full_name, affiliation, orcid_id)`)
		.eq('id', id)
		.maybeSingle();
	fail(error, fallback);
	if (!data) throw new Error(fallback);
	const { owner, ...project } = data;
	return { ...(project as Project), owner: asOwner(owner) };
}

export interface PublicSupporter {
	donor_name: string;
	amount_usd: string;
	gifted_at: string;
}

export interface OwnGift {
	id: string;
	amount_usd: string;
	show_name: boolean;
	created_at: string;
}

/** Opted-in names for a listed project. Drafts and unnamed gifts are omitted. */
export async function listPublicDonors(projectId: string): Promise<PublicSupporter[]> {
	const client = requireClient();
	const { data, error } = await client.rpc('project_public_donors', {
		target_project: projectId
	});
	if (error) {
		console.error(error.message);
		return [];
	}
	if (!Array.isArray(data)) return [];
	return data.flatMap((row) => {
		if (!row || typeof row !== 'object') return [];
		const record = row as { donor_name?: unknown; amount_usd?: unknown; gifted_at?: unknown };
		if (typeof record.donor_name !== 'string' || typeof record.gifted_at !== 'string') return [];
		return [
			{
				donor_name: record.donor_name,
				amount_usd: asMoney(record.amount_usd),
				gifted_at: record.gifted_at
			}
		];
	});
}

/** Gifts the signed-in donor made on this project, including the name flag. */
export async function listOwnGifts(projectId: string): Promise<OwnGift[]> {
	const client = requireClient();
	const { data: sessionData } = await client.auth.getSession();
	const userId = sessionData.session?.user.id;
	if (!userId) return [];
	const { data, error } = await client
		.from('donations')
		.select('id, amount_usd, show_name, created_at')
		.eq('project_id', projectId)
		.eq('donor_id', userId)
		.order('created_at', { ascending: false });
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).flatMap((row) => {
		if (typeof row.id !== 'string' || typeof row.created_at !== 'string') return [];
		return [
			{
				id: row.id,
				amount_usd: asMoney(row.amount_usd),
				show_name: row.show_name === true,
				created_at: row.created_at
			}
		];
	});
}

/** The donor turns their own public name on or off. */
export async function setGiftShowName(id: string, showName: boolean): Promise<void> {
	const client = requireClient();
	const { error } = await client.from('donations').update({ show_name: showName }).eq('id', id);
	if (error) throw new Error(error.message);
}

/** Live escrow read. Callers must not write the result into IndexedDB. */
export async function getEscrowBalance(projectId: string): Promise<number | null> {
	const client = requireClient();
	const { data, error } = await client.rpc('project_escrow_balance', {
		target_project: projectId
	});
	if (error) {
		console.error(error.message);
		return null;
	}
	if (data == null) return null;
	const amount = typeof data === 'number' ? data : Number(data);
	return Number.isFinite(amount) ? amount : null;
}

export async function createDraft(input: ProjectDraftInput, fallback: string): Promise<string> {
	const client = requireClient();
	const { data, error } = await client
		.from('projects')
		.insert({
			title: input.title.trim(),
			plain_english_summary: input.plain_english_summary.trim(),
			technical_abstract: input.technical_abstract.trim(),
			field_id: input.field_id,
			subfield_id: input.subfield_id,
			...(input.license !== undefined ? { license: input.license } : {}),
			...(input.language_code ? { language_code: input.language_code.trim().toLowerCase() } : {})
		})
		.select('id')
		.single();
	fail(error, fallback);
	if (!data) throw new Error(fallback);
	return data.id;
}

export async function updateProject(
	id: string,
	input: ProjectDraftInput & { status?: Project['status'] },
	fallback: string
): Promise<void> {
	const client = requireClient();
	const { error } = await client
		.from('projects')
		.update({
			title: input.title.trim(),
			plain_english_summary: input.plain_english_summary.trim(),
			technical_abstract: input.technical_abstract.trim(),
			field_id: input.field_id,
			subfield_id: input.subfield_id,
			...(input.license !== undefined ? { license: input.license } : {}),
			...(input.language_code ? { language_code: input.language_code.trim().toLowerCase() } : {}),
			...(input.status ? { status: input.status } : {})
		})
		.eq('id', id);
	fail(error, fallback);
}

export async function updateProfile(
	id: string,
	profile: Pick<Profile, 'full_name' | 'affiliation' | 'bio'>,
	fallback: string
): Promise<void> {
	const client = requireClient();
	const { error } = await client
		.from('users')
		.update({
			full_name: profile.full_name.trim(),
			affiliation: profile.affiliation?.trim() || null,
			bio: profile.bio.trim()
		})
		.eq('id', id);
	fail(error, fallback);
}

function asAuthor(value: unknown): ReviewThread['author'] {
	const row = Array.isArray(value) ? value[0] : value;
	if (!row || typeof row !== 'object') return null;
	const name = (row as { full_name?: unknown }).full_name;
	if (typeof name !== 'string' || name.trim() === '') return null;
	return { full_name: name };
}

export async function listRevisions(
	projectId: string,
	fallback: string
): Promise<ProjectRevision[]> {
	const client = requireClient();
	const { data, error } = await client
		.from('commits')
		.select(
			'id, project_id, commit_hash, parent_hash, summary, author_id, is_milestone, created_at'
		)
		.eq('project_id', projectId)
		.order('created_at', { ascending: false });
	fail(error, fallback);
	return (data ?? []) as ProjectRevision[];
}

export async function listReviews(projectId: string, fallback: string): Promise<ReviewThread[]> {
	const client = requireClient();
	const { data, error } = await client
		.from('review_threads')
		.select(
			'id, project_id, parent_id, commit_hash, author_id, category, body, status, created_at, author:users(full_name)'
		)
		.eq('project_id', projectId)
		.order('created_at', { ascending: true });
	fail(error, fallback);
	return (data ?? []).map((row) => {
		const { author, ...thread } = row;
		return { ...(thread as Omit<ReviewThread, 'author'>), author: asAuthor(author) };
	});
}

function asMoney(value: unknown): string {
	if (typeof value === 'number' && Number.isFinite(value)) return value.toString();
	if (typeof value === 'string') return value;
	return '0';
}

/** Public release list. A missing table degrades to an empty list so the project page still opens. */
export async function listTranches(projectId: string): Promise<Tranche[]> {
	const client = requireClient();
	const { data, error } = await client
		.from('tranches')
		.select('id, project_id, amount_usd, status, created_at, unlocked_at')
		.eq('project_id', projectId)
		.order('created_at', { ascending: false });
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).map((row) => ({
		...(row as Tranche),
		amount_usd: asMoney(row.amount_usd)
	}));
}

/** Bank transfers for the signed-in project lead. Other viewers receive an empty list. */
export async function listPayouts(projectId: string): Promise<Payout[]> {
	const client = requireClient();
	const { data, error } = await client
		.from('payouts')
		.select('id, project_id, tranche_id, amount_usd, status, created_at, updated_at')
		.eq('project_id', projectId)
		.order('created_at', { ascending: false });
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).map((row) => ({
		...(row as Payout),
		amount_usd: asMoney(row.amount_usd)
	}));
}

export async function postReview(input: ReviewDraftInput, fallback: string): Promise<void> {
	const client = requireClient();
	const { error } = await client.from('review_threads').insert({
		project_id: input.project_id,
		category: input.category,
		body: input.body.trim(),
		commit_hash: input.commit_hash.trim()
	});
	fail(error, fallback);
}

export async function postReply(input: ReviewReplyInput, fallback: string): Promise<void> {
	const client = requireClient();
	const { error } = await client.from('review_threads').insert({
		project_id: input.project_id,
		parent_id: input.parent_id,
		category: 'question',
		body: input.body.trim()
	});
	fail(error, fallback);
}

export async function listHeartbeats(
	projectId: string,
	fallback: string
): Promise<ActivityHeartbeat[]> {
	const client = requireClient();
	const { data, error } = await client
		.from('activity_heartbeats')
		.select('id, project_id, source, state, summary, created_at')
		.eq('project_id', projectId)
		.order('created_at', { ascending: false });
	fail(error, fallback);
	return (data ?? []) as ActivityHeartbeat[];
}

export async function sendActivityCheck(
	projectId: string
): Promise<'sent' | 'email_not_configured' | 'missing_email' | 'not_listed' | 'error'> {
	const client = requireClient();
	const { data, error } = await client.functions.invoke('heartbeat-dispatch', {
		body: { project_id: projectId }
	});
	if (error) return 'error';
	if (!data || typeof data !== 'object') return 'error';
	const row = data as { ok?: boolean; error?: string };
	if (row.ok) return 'sent';
	if (
		row.error === 'email_not_configured' ||
		row.error === 'missing_email' ||
		row.error === 'not_listed'
	) {
		return row.error;
	}
	return 'error';
}

export async function confirmActivity(
	token: string,
	choice: 'active' | 'paused'
): Promise<'active' | 'paused' | 'invalid' | 'error'> {
	const client = requireClient();
	const { data, error } = await client.functions.invoke('heartbeat-confirm', {
		body: { token, choice }
	});
	if (error) return 'error';
	if (!data || typeof data !== 'object') return 'error';
	const row = data as { ok?: boolean; state?: string };
	if (row.ok && row.state === 'confirmed_active') return 'active';
	if (row.ok && row.state === 'confirmed_paused') return 'paused';
	if (row.ok === false) return 'invalid';
	return 'error';
}

export async function listOsfFiles(projectId: string, fallback: string): Promise<OsfFile[]> {
	const client = requireClient();
	const { data, error } = await client
		.from('osf_files')
		.select('id, project_id, osf_file_id, name, path, size_bytes, modified_at, imported_at')
		.eq('project_id', projectId)
		.order('path', { ascending: true });
	fail(error, fallback);
	return (data ?? []) as OsfFile[];
}

export async function countOsfFiles(projectId: string): Promise<number> {
	const client = requireClient();
	const { count, error } = await client
		.from('osf_files')
		.select('id', { count: 'exact', head: true })
		.eq('project_id', projectId);
	if (error) {
		console.error(error.message);
		return 0;
	}
	return count ?? 0;
}

export class OsfNodeAlreadyLinkedError extends Error {
	constructor() {
		super('osf-already-linked');
		this.name = 'OsfNodeAlreadyLinkedError';
	}
}

export async function linkOsfFiles(
	projectId: string,
	nodeId: string,
	files: OsfImportedFile[],
	fallback: string
): Promise<void> {
	const client = requireClient();
	const { data: updated, error: linkError } = await client
		.from('projects')
		.update({ osf_node_id: nodeId })
		.eq('id', projectId)
		.select('id')
		.maybeSingle();
	if (linkError?.code === '23505') throw new OsfNodeAlreadyLinkedError();
	fail(linkError, fallback);
	if (!updated) throw new Error(fallback);

	if (files.length === 0) {
		const { error: clearError } = await client
			.from('osf_files')
			.delete()
			.eq('project_id', projectId);
		fail(clearError, fallback);
		return;
	}

	const { data: existing, error: listError } = await client
		.from('osf_files')
		.select('id, osf_file_id, name, path, size_bytes, modified_at')
		.eq('project_id', projectId);
	fail(listError, fallback);

	const plan = planOsfFileSync((existing ?? []) as ExistingOsfFileRow[], files);

	if (plan.toInsert.length > 0) {
		const { error: insertError } = await client.from('osf_files').insert(
			plan.toInsert.map((file) => ({
				project_id: projectId,
				osf_file_id: file.osf_file_id,
				name: file.name,
				path: file.path,
				size_bytes: file.size_bytes,
				modified_at: file.modified_at
			}))
		);
		fail(insertError, fallback);
	}

	for (const entry of plan.toUpdate) {
		const { error: updateError } = await client
			.from('osf_files')
			.update(entry.patch)
			.eq('id', entry.id)
			.eq('project_id', projectId);
		fail(updateError, fallback);
	}

	if (plan.toDeleteIds.length > 0) {
		const { error: deleteError } = await client
			.from('osf_files')
			.delete()
			.eq('project_id', projectId)
			.in('id', plan.toDeleteIds);
		fail(deleteError, fallback);
	}
}

export async function unlinkOsfProject(projectId: string, fallback: string): Promise<void> {
	const client = requireClient();
	const { data: updated, error: unlinkError } = await client
		.from('projects')
		.update({ osf_node_id: null })
		.eq('id', projectId)
		.select('id')
		.maybeSingle();
	fail(unlinkError, fallback);
	if (!updated) throw new Error(fallback);

	const { error: clearError } = await client.from('osf_files').delete().eq('project_id', projectId);
	fail(clearError, fallback);
}
