// apps/web/src/lib/moderation.ts
import { PUBLIC_SUPABASE_ANON_KEY } from '$app/env/public';
import {
	isUuid,
	type ContentReport,
	type ContentReportInput,
	type ModerationAction,
	type ModerationActionKind,
	type ProjectStatus,
	type TakedownState,
	type UserRole
} from '@stoa/types';
import { supabase, supabaseConfigured, supabaseUrl } from '#lib/supabase.ts';

export const REPORT_MIN_LENGTH = 20;
export const REPORT_MAX_LENGTH = 4000;
export const MODERATION_REASON_MIN_LENGTH = 10;
export const MODERATION_REASON_MAX_LENGTH = 4000;
export const PUBLIC_NOTICE_MAX_LENGTH = 500;

export interface ModerationQueueItem extends ContentReport {
	project: { id: string; title: string; status: ProjectStatus } | null;
	artifact: {
		id: string;
		path: string;
		takedown_state: TakedownState;
		takedown_notice: string | null;
	} | null;
}

export type SubmitReportResult =
	| { status: 'submitted'; report: ContentReport }
	| { status: 'too_short' }
	| { status: 'duplicate' }
	| { status: 'rate_limited' }
	| { status: 'not_reportable' }
	| { status: 'not_set_up' }
	| { status: 'sign_in' }
	| { status: 'error' };

export type ApplyModerationResult =
	| { status: 'applied'; actionId: string }
	| { status: 'too_short' }
	| { status: 'forbidden' }
	| { status: 'rejected'; detail: string }
	| { status: 'not_set_up' }
	| { status: 'sign_in' }
	| { status: 'error' };

export function isStaffRole(role: UserRole | string | null | undefined): boolean {
	return role === 'moderator' || role === 'admin';
}

export async function submitContentReport(input: ContentReportInput): Promise<SubmitReportResult> {
	if (!supabase || !supabaseConfigured) return { status: 'not_set_up' };
	if (!isUuid(input.project_id)) return { status: 'error' };
	if (input.artifact_id && !isUuid(input.artifact_id)) return { status: 'error' };

	const body = input.body.trim();
	if (body.length < REPORT_MIN_LENGTH || body.length > REPORT_MAX_LENGTH) {
		return { status: 'too_short' };
	}

	const { data: sessionData } = await supabase.auth.getSession();
	const token = sessionData.session?.access_token;
	if (!token) return { status: 'sign_in' };

	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/content-report`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token}`
			},
			body: JSON.stringify({
				project_id: input.project_id,
				artifact_id: input.artifact_id ?? null,
				category: input.category,
				body
			})
		});

		if (response.status === 404 || response.status === 503) return { status: 'not_set_up' };
		const payload = (await response.json().catch(() => null)) as {
			ok?: boolean;
			error?: string;
			report?: ContentReport;
		} | null;

		if (response.ok && payload?.ok && payload.report) {
			return { status: 'submitted', report: payload.report };
		}
		if (payload?.error === 'moderation_disabled') return { status: 'not_set_up' };
		if (payload?.error === 'sign_in' || response.status === 401) return { status: 'sign_in' };
		if (payload?.error === 'duplicate_report' || response.status === 409) {
			return { status: 'duplicate' };
		}
		if (payload?.error === 'rate_limited' || response.status === 429) {
			return { status: 'rate_limited' };
		}
		if (payload?.error === 'project_not_reportable') return { status: 'not_reportable' };
		return { status: 'error' };
	} catch (error) {
		console.error(error);
		return { status: 'error' };
	}
}

export interface ApplyModerationInput {
	projectId: string;
	kind: ModerationActionKind;
	reason: string;
	artifactId?: string | null;
	reportId?: string | null;
	publicNotice?: string | null;
}

export async function applyModerationAction(
	input: ApplyModerationInput
): Promise<ApplyModerationResult> {
	if (!supabase || !supabaseConfigured) return { status: 'not_set_up' };
	if (!isUuid(input.projectId)) return { status: 'error' };
	if (input.artifactId && !isUuid(input.artifactId)) return { status: 'error' };
	if (input.reportId && !isUuid(input.reportId)) return { status: 'error' };

	const reason = input.reason.trim();
	if (
		reason.length < MODERATION_REASON_MIN_LENGTH ||
		reason.length > MODERATION_REASON_MAX_LENGTH
	) {
		return { status: 'too_short' };
	}
	const notice = input.publicNotice?.trim() || null;
	if (notice && notice.length > PUBLIC_NOTICE_MAX_LENGTH) {
		return { status: 'error' };
	}

	const { data: sessionData } = await supabase.auth.getSession();
	const token = sessionData.session?.access_token;
	if (!token) return { status: 'sign_in' };

	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/moderate-content`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token}`
			},
			body: JSON.stringify({
				project_id: input.projectId,
				kind: input.kind,
				reason,
				artifact_id: input.artifactId ?? null,
				report_id: input.reportId ?? null,
				public_notice: notice
			})
		});

		if (response.status === 404 || response.status === 503) return { status: 'not_set_up' };
		const payload = (await response.json().catch(() => null)) as {
			ok?: boolean;
			error?: string;
			detail?: string;
			action_id?: string;
		} | null;

		if (response.ok && payload?.ok && typeof payload.action_id === 'string') {
			return { status: 'applied', actionId: payload.action_id };
		}
		if (payload?.error === 'moderation_disabled') return { status: 'not_set_up' };
		if (payload?.error === 'sign_in' || response.status === 401) return { status: 'sign_in' };
		if (payload?.error === 'forbidden' || response.status === 403) return { status: 'forbidden' };
		if (payload?.error === 'moderation_rejected') {
			return { status: 'rejected', detail: payload.detail ?? '' };
		}
		return { status: 'error' };
	} catch (error) {
		console.error(error);
		return { status: 'error' };
	}
}

function asProjectSummary(value: unknown): ModerationQueueItem['project'] {
	const row = Array.isArray(value) ? value[0] : value;
	if (!row || typeof row !== 'object') return null;
	const item = row as { id?: unknown; title?: unknown; status?: unknown };
	if (
		typeof item.id !== 'string' ||
		typeof item.title !== 'string' ||
		typeof item.status !== 'string'
	) {
		return null;
	}
	return { id: item.id, title: item.title, status: item.status as ProjectStatus };
}

function asArtifactSummary(value: unknown): ModerationQueueItem['artifact'] {
	const row = Array.isArray(value) ? value[0] : value;
	if (!row || typeof row !== 'object') return null;
	const item = row as {
		id?: unknown;
		path?: unknown;
		takedown_state?: unknown;
		takedown_notice?: unknown;
	};
	if (
		typeof item.id !== 'string' ||
		typeof item.path !== 'string' ||
		typeof item.takedown_state !== 'string'
	) {
		return null;
	}
	return {
		id: item.id,
		path: item.path,
		takedown_state: item.takedown_state as TakedownState,
		takedown_notice: typeof item.takedown_notice === 'string' ? item.takedown_notice : null
	};
}

/** Staff queue of content reports with project and optional artifact context. */
export async function listModerationQueue(fallback: string): Promise<ModerationQueueItem[]> {
	if (!supabase || !supabaseConfigured) return [];
	const { data, error } = await supabase
		.from('content_reports')
		.select(
			'id, project_id, artifact_id, reporter_id, category, body, status, created_at, project:projects(id, title, status), artifact:published_artifacts(id, path, takedown_state, takedown_notice)'
		)
		.order('created_at', { ascending: false })
		.limit(100);
	if (error) {
		console.error(error.message);
		throw new Error(fallback);
	}
	return (data ?? []).map((row) => {
		const { project, artifact, ...report } = row;
		return {
			...(report as ContentReport),
			project: asProjectSummary(project),
			artifact: asArtifactSummary(artifact)
		};
	});
}

/** Recent append-only moderation actions visible to staff. */
export async function listModerationActions(fallback: string): Promise<ModerationAction[]> {
	if (!supabase || !supabaseConfigured) return [];
	const { data, error } = await supabase
		.from('moderation_actions')
		.select(
			'id, project_id, artifact_id, report_id, actor_id, kind, reason, public_notice, created_at'
		)
		.order('created_at', { ascending: false })
		.limit(50);
	if (error) {
		console.error(error.message);
		throw new Error(fallback);
	}
	return (data ?? []) as ModerationAction[];
}
