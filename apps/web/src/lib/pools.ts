// apps/web/src/lib/pools.ts
import { PUBLIC_SUPABASE_ANON_KEY } from '$app/env/public';
import {
	isSafeHttpUrl,
	type DonationStatus,
	type FieldPoolCycle,
	type FieldPoolPublicSupporter,
	type FieldPoolStanding,
	type FieldPoolSummary,
	type FieldPoolVote,
	type PoolCycleStatus
} from '@stoa/types';
import { isProjectStatus } from '#lib/search.ts';
import { supabase, supabaseConfigured, supabaseUrl } from '#lib/supabase.ts';

export const POOL_RATIONALE_MAX_LENGTH = 500;

export interface OwnFieldPoolGift {
	id: string;
	field_id: string;
	subfield_id: string | null;
	amount_usd: string;
	show_name: boolean;
	status: DonationStatus;
	created_at: string;
}

export type PoolGiftResult =
	| { status: 'ready'; redirectUrl: string }
	| { status: 'not_set_up' }
	| { status: 'test_mode_only' }
	| { status: 'refused' }
	| { status: 'invalid_field' }
	| { status: 'invalid_amount' }
	| { status: 'sign_in' }
	| { status: 'error' };

export type PoolVoteResult =
	| { status: 'saved' }
	| { status: 'sign_in' }
	| { status: 'cycle_closed' }
	| { status: 'self_vote' }
	| { status: 'coauthor_vote' }
	| { status: 'not_eligible' }
	| { status: 'error' };

function asMoney(value: unknown): string {
	if (typeof value === 'number' && Number.isFinite(value)) return value.toString();
	if (typeof value === 'string') return value;
	return '0';
}

function asCount(value: unknown): number {
	const count = typeof value === 'number' ? value : Number(value);
	return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
}

function isPoolCycleStatus(value: unknown): value is PoolCycleStatus {
	return value === 'open' || value === 'closed' || value === 'distributed';
}

function isDonationStatus(value: unknown): value is DonationStatus {
	return (
		value === 'pending' || value === 'escrowed' || value === 'cascaded' || value === 'refunded'
	);
}

/** Pick the requested field slug if present in the live pool list, else fall back to the first pool. */
export function selectInitialFieldSlug(
	summaries: readonly Pick<FieldPoolSummary, 'field_slug'>[],
	requestedSlug: string | null | undefined
): string {
	const cleaned = (requestedSlug ?? '').trim().toLowerCase();
	if (cleaned && summaries.some((item) => item.field_slug === cleaned)) {
		return cleaned;
	}
	return summaries[0]?.field_slug ?? '';
}

export function mapPoolVoteError(message: string): Exclude<PoolVoteResult, { status: 'saved' }> {
	const lower = message.toLowerCase();
	if (lower.includes('not authenticated')) return { status: 'sign_in' };
	if (lower.includes('closed') || lower.includes('cycle not found')) {
		return { status: 'cycle_closed' };
	}
	if (lower.includes('project leads cannot vote')) return { status: 'self_vote' };
	if (lower.includes('co-authors cannot vote')) return { status: 'coauthor_vote' };
	if (lower.includes('not eligible') || lower.includes('does not belong')) {
		return { status: 'not_eligible' };
	}
	return { status: 'error' };
}

/** Live discipline grant pool rollups. Callers must not write balances into IndexedDB. */
export async function listFieldPoolSummaries(
	fieldSlug?: string | null
): Promise<FieldPoolSummary[]> {
	if (!supabase) return [];
	const cleaned = (fieldSlug ?? '').trim().toLowerCase();
	const { data, error } = await supabase.rpc('field_pool_summary', {
		target_field_slug: cleaned.length > 0 ? cleaned : null
	});
	if (error) {
		console.error(error.message);
		throw new Error('field-pool-summary-failed');
	}
	if (!Array.isArray(data)) return [];
	return data.flatMap((row) => {
		if (!row || typeof row !== 'object') return [];
		const record = row as Record<string, unknown>;
		if (typeof record.field_id !== 'string' || typeof record.field_slug !== 'string') return [];
		return [
			{
				field_id: record.field_id,
				field_slug: record.field_slug,
				from_project_splits_usd: asMoney(record.from_project_splits_usd),
				from_direct_gifts_usd: asMoney(record.from_direct_gifts_usd),
				total_pool_usd: asMoney(record.total_pool_usd),
				active_project_count: asCount(record.active_project_count),
				open_foundation_count: asCount(record.open_foundation_count)
			}
		];
	});
}

/** Live opt-in public supporters for direct field grant pool gifts. */
export async function listFieldPoolPublicDonors(
	fieldId: string
): Promise<FieldPoolPublicSupporter[]> {
	if (!supabase || !fieldId) return [];
	const { data, error } = await supabase.rpc('field_pool_public_donors', {
		target_field_id: fieldId
	});
	if (error) {
		console.error(error.message);
		return [];
	}
	if (!Array.isArray(data)) return [];
	return data.flatMap((row) => {
		if (!row || typeof row !== 'object') return [];
		const record = row as Record<string, unknown>;
		if (typeof record.donor_name !== 'string' || typeof record.gifted_at !== 'string') return [];
		return [
			{
				donor_name: record.donor_name,
				subfield_slug: typeof record.subfield_slug === 'string' ? record.subfield_slug : null,
				amount_usd: asMoney(record.amount_usd),
				gifted_at: record.gifted_at
			}
		];
	});
}

/** Signed-in donor's own direct gifts to this field pool, including name visibility toggle. */
export async function listOwnFieldPoolGifts(fieldId: string): Promise<OwnFieldPoolGift[]> {
	if (!supabase || !fieldId) return [];
	const { data: sessionData } = await supabase.auth.getSession();
	const userId = sessionData.session?.user.id;
	if (!userId) return [];
	const { data, error } = await supabase
		.from('field_pool_gifts')
		.select('id, field_id, subfield_id, amount_usd, show_name, status, created_at')
		.eq('field_id', fieldId)
		.eq('donor_id', userId)
		.order('created_at', { ascending: false });
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).flatMap((row) => {
		if (
			typeof row.id !== 'string' ||
			typeof row.field_id !== 'string' ||
			typeof row.created_at !== 'string' ||
			!isDonationStatus(row.status)
		) {
			return [];
		}
		return [
			{
				id: row.id,
				field_id: row.field_id,
				subfield_id: typeof row.subfield_id === 'string' ? row.subfield_id : null,
				amount_usd: asMoney(row.amount_usd),
				show_name: row.show_name === true,
				status: row.status,
				created_at: row.created_at
			}
		];
	});
}

export async function setFieldPoolGiftShowName(
	giftId: string,
	showName: boolean
): Promise<boolean> {
	if (!supabase || !giftId) return false;
	const { data, error } = await supabase
		.from('field_pool_gifts')
		.update({ show_name: showName })
		.eq('id', giftId)
		.select('id');
	if (error) {
		console.error(error.message);
		return false;
	}
	return Array.isArray(data) && data.length > 0;
}

/** Start a direct 95%/5% gift to a field grant pool via the field-pool-onramp Edge Function. */
export async function startFieldPoolGift(input: {
	fieldId: string;
	subfieldId?: string | null;
	amountUsd: string;
	coverProcessingFee: boolean;
	showName: boolean;
}): Promise<PoolGiftResult> {
	if (!supabase || !supabaseConfigured) return { status: 'not_set_up' };
	const { data } = await supabase.auth.getSession();
	const token = data.session?.access_token;
	if (!token) return { status: 'sign_in' };
	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/field-pool-onramp`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token}`
			},
			body: JSON.stringify({
				field_id: input.fieldId,
				subfield_id: input.subfieldId || null,
				amount_usd: input.amountUsd,
				cover_processing_fee: input.coverProcessingFee,
				show_name: input.showName
			})
		});
		if (response.status === 401) return { status: 'sign_in' };
		if (response.status === 404 || response.status === 503) return { status: 'not_set_up' };
		const body = (await response.json().catch(() => null)) as {
			status?: string;
			redirectUrl?: string;
		} | null;
		if (body?.status === 'not_set_up') return { status: 'not_set_up' };
		if (body?.status === 'test_mode_only') return { status: 'test_mode_only' };
		if (body?.status === 'refused') return { status: 'refused' };
		if (body?.status === 'invalid_field') return { status: 'invalid_field' };
		if (body?.status === 'invalid_amount') return { status: 'invalid_amount' };
		if (body?.status === 'sign_in') return { status: 'sign_in' };
		if (body?.status === 'ready' && isSafeHttpUrl(body.redirectUrl)) {
			return { status: 'ready', redirectUrl: body.redirectUrl };
		}
		return { status: 'error' };
	} catch (error) {
		console.error(error);
		return { status: 'not_set_up' };
	}
}

export async function listOpenPoolCycles(): Promise<FieldPoolCycle[]> {
	if (!supabase) return [];
	const { data, error } = await supabase
		.from('field_pool_cycles')
		.select('id, slug, title, status, opens_at, closes_at, created_at')
		.eq('status', 'open')
		.order('closes_at', { ascending: true });
	if (error) {
		console.error(error.message);
		return [];
	}
	return (data ?? []).flatMap((row) => {
		if (
			typeof row.id !== 'string' ||
			typeof row.slug !== 'string' ||
			typeof row.title !== 'string' ||
			!isPoolCycleStatus(row.status) ||
			typeof row.opens_at !== 'string' ||
			typeof row.closes_at !== 'string' ||
			typeof row.created_at !== 'string'
		) {
			return [];
		}
		return [
			{
				id: row.id,
				slug: row.slug,
				title: row.title,
				status: row.status,
				opens_at: row.opens_at,
				closes_at: row.closes_at,
				created_at: row.created_at
			}
		];
	});
}

/** Public aggregate non-binding advisory standings for a cycle and field. */
export async function listFieldPoolStandings(
	cycleId: string,
	fieldId: string
): Promise<FieldPoolStanding[]> {
	if (!supabase || !cycleId || !fieldId) return [];
	const { data, error } = await supabase.rpc('field_pool_standings', {
		target_cycle_id: cycleId,
		target_field_id: fieldId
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
			typeof record.project_id !== 'string' ||
			typeof record.project_title !== 'string' ||
			typeof record.project_status !== 'string' ||
			!isProjectStatus(record.project_status)
		) {
			return [];
		}
		return [
			{
				project_id: record.project_id,
				project_title: record.project_title,
				project_status: record.project_status,
				owner_name: typeof record.owner_name === 'string' ? record.owner_name : '',
				advisory_vote_count: asCount(record.advisory_vote_count)
			}
		];
	});
}

/** Signed-in voter's private advisory signal for one field in one open cycle. */
export async function getMyFieldPoolVote(
	cycleId: string,
	fieldId: string
): Promise<FieldPoolVote | null> {
	if (!supabase || !cycleId || !fieldId) return null;
	const { data: sessionData } = await supabase.auth.getSession();
	const userId = sessionData.session?.user.id;
	if (!userId) return null;
	const { data, error } = await supabase
		.from('field_pool_votes')
		.select('id, cycle_id, field_id, project_id, voter_id, rationale, created_at, updated_at')
		.eq('cycle_id', cycleId)
		.eq('field_id', fieldId)
		.eq('voter_id', userId)
		.maybeSingle();
	if (error) {
		console.error(error.message);
		return null;
	}
	if (
		!data ||
		typeof data.id !== 'string' ||
		typeof data.cycle_id !== 'string' ||
		typeof data.field_id !== 'string' ||
		typeof data.project_id !== 'string' ||
		typeof data.voter_id !== 'string' ||
		typeof data.created_at !== 'string' ||
		typeof data.updated_at !== 'string'
	) {
		return null;
	}
	return {
		id: data.id,
		cycle_id: data.cycle_id,
		field_id: data.field_id,
		project_id: data.project_id,
		voter_id: data.voter_id,
		rationale: typeof data.rationale === 'string' ? data.rationale : '',
		created_at: data.created_at,
		updated_at: data.updated_at
	};
}

/** Cast or update the signed-in voter's non-binding advisory signal for a field in an open cycle. */
export async function castFieldPoolVote(input: {
	cycleId: string;
	fieldId: string;
	projectId: string;
	rationale: string;
	existingVoteId?: string | null;
}): Promise<PoolVoteResult> {
	if (!supabase) return { status: 'error' };
	const { data: sessionData } = await supabase.auth.getSession();
	const userId = sessionData.session?.user.id;
	if (!userId) return { status: 'sign_in' };

	const rationale = input.rationale.trim().slice(0, POOL_RATIONALE_MAX_LENGTH);
	if (input.existingVoteId) {
		const { data, error } = await supabase
			.from('field_pool_votes')
			.update({ project_id: input.projectId, rationale })
			.eq('id', input.existingVoteId)
			.select('id');
		if (error) {
			console.error(error.message);
			return mapPoolVoteError(error.message);
		}
		return Array.isArray(data) && data.length > 0 ? { status: 'saved' } : { status: 'error' };
	}

	const { data, error } = await supabase
		.from('field_pool_votes')
		.insert({
			cycle_id: input.cycleId,
			field_id: input.fieldId,
			project_id: input.projectId,
			rationale
		})
		.select('id');

	if (error?.code === '23505') {
		// Handle concurrent double-submit cleanly by updating the existing vote row for this cycle+field.
		const retry = await supabase
			.from('field_pool_votes')
			.update({ project_id: input.projectId, rationale })
			.eq('cycle_id', input.cycleId)
			.eq('field_id', input.fieldId)
			.eq('voter_id', userId)
			.select('id');
		if (retry.error) {
			console.error(retry.error.message);
			return mapPoolVoteError(retry.error.message);
		}
		return Array.isArray(retry.data) && retry.data.length > 0
			? { status: 'saved' }
			: { status: 'error' };
	}
	if (error) {
		console.error(error.message);
		return mapPoolVoteError(error.message);
	}
	return Array.isArray(data) && data.length > 0 ? { status: 'saved' } : { status: 'error' };
}

export async function withdrawFieldPoolVote(
	voteId: string
): Promise<'withdrawn' | 'cycle_closed' | 'error'> {
	if (!supabase || !voteId) return 'error';
	const { data, error } = await supabase
		.from('field_pool_votes')
		.delete()
		.eq('id', voteId)
		.select('id');
	if (error) {
		console.error(error.message);
		return error.message.toLowerCase().includes('closes') ? 'cycle_closed' : 'error';
	}
	return Array.isArray(data) && data.length > 0 ? 'withdrawn' : 'error';
}
