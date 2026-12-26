// apps/web/src/lib/translations.ts
import { PUBLIC_SUPABASE_ANON_KEY } from '$app/env/public';
import { isUuid, type ProjectSummaryTranslation } from '@stoa/types';
import { DEFAULT_LANGUAGE_CODE, normalizeLanguageCode } from '#lib/languages.ts';
import { sha256HexFromBytes } from '#lib/publishing.ts';
import { supabase, supabaseConfigured, supabaseUrl } from '#lib/supabase.ts';

export const SUMMARY_TRANSLATION_MAX_LENGTH = 4000;
export const SUMMARY_PROVIDER_MAX_LENGTH = 120;

const TRANSLATION_COLUMNS =
	'id, project_id, target_language, source_language, source_sha256, translated_summary, is_machine_translated, provider_label, created_at, updated_at';

export interface DisplayedSummary {
	text: string;
	showingTranslation: boolean;
	translation: ProjectSummaryTranslation | null;
	isStale: boolean;
	sourceLanguage: string;
	targetLanguage: string | null;
}

export type SaveSummaryTranslationResult = 'saved' | 'empty_summary' | 'invalid' | 'error';

export type RequestMachineTranslationResult =
	| { status: 'generated'; translation: ProjectSummaryTranslation; cached: boolean }
	| { status: 'not_configured' }
	| { status: 'empty_summary' }
	| { status: 'same_language' }
	| { status: 'halted' }
	| { status: 'forbidden' }
	| { status: 'error' };

/** Compute lowercase SHA-256 hex digest matching the Edge Function's trimmed summary hash. */
export async function computeSummarySha256(summary: string): Promise<string | null> {
	const trimmed = summary.trim();
	if (!trimmed) return null;
	return sha256HexFromBytes(new TextEncoder().encode(trimmed));
}

/**
 * Pick the original or translated plain-language summary for the current UI locale.
 * Pure helper so stale detection and original-vs-translated toggle stay deterministic.
 */
export function selectDisplayedSummary(input: {
	summary: string;
	sourceLanguage: string | null | undefined;
	sourceSha256: string | null;
	activeLocale: string | null | undefined;
	translations: readonly ProjectSummaryTranslation[];
	showOriginal: boolean;
}): DisplayedSummary {
	const sourceLanguage = normalizeLanguageCode(input.sourceLanguage) ?? DEFAULT_LANGUAGE_CODE;
	const activeLocale = normalizeLanguageCode(input.activeLocale) ?? DEFAULT_LANGUAGE_CODE;

	const match =
		activeLocale !== sourceLanguage
			? (input.translations.find(
					(row) =>
						normalizeLanguageCode(row.target_language) === activeLocale &&
						row.translated_summary.trim().length > 0
				) ?? null)
			: null;

	const isStale =
		match != null &&
		input.sourceSha256 != null &&
		match.source_sha256.toLowerCase() !== input.sourceSha256.toLowerCase();

	if (match && !input.showOriginal) {
		return {
			text: match.translated_summary,
			showingTranslation: true,
			translation: match,
			isStale,
			sourceLanguage,
			targetLanguage: match.target_language
		};
	}

	return {
		text: input.summary,
		showingTranslation: false,
		translation: match,
		isStale,
		sourceLanguage,
		targetLanguage: match?.target_language ?? null
	};
}

/** Load saved plain-language summary translations for a project. */
export async function listProjectSummaryTranslations(
	projectId: string
): Promise<ProjectSummaryTranslation[]> {
	if (!supabase || !isUuid(projectId)) return [];
	const { data, error } = await supabase
		.from('project_summary_translations')
		.select(TRANSLATION_COLUMNS)
		.eq('project_id', projectId)
		.order('target_language', { ascending: true });
	if (error) {
		console.error(error);
		return [];
	}
	return (data ?? []) as ProjectSummaryTranslation[];
}

/**
 * Save a translated summary using explicit update-or-insert rather than PostgREST upsert
 * so column-level UPDATE grants on project_summary_translations remain strict.
 */
export async function saveProjectSummaryTranslation(input: {
	projectId: string;
	targetLanguage: string;
	sourceSummary: string;
	translatedSummary: string;
	isMachineTranslated: boolean;
	providerLabel?: string | null;
}): Promise<SaveSummaryTranslationResult> {
	if (!supabase || !isUuid(input.projectId)) return 'invalid';
	const targetLanguage = normalizeLanguageCode(input.targetLanguage);
	const translatedSummary = input.translatedSummary.trim();
	if (
		!targetLanguage ||
		translatedSummary.length === 0 ||
		translatedSummary.length > SUMMARY_TRANSLATION_MAX_LENGTH
	) {
		return 'invalid';
	}

	const sourceSha256 = await computeSummarySha256(input.sourceSummary);
	if (!sourceSha256) return 'empty_summary';

	const cleanedProvider = input.providerLabel?.trim() || null;
	if (cleanedProvider && cleanedProvider.length > SUMMARY_PROVIDER_MAX_LENGTH) {
		return 'invalid';
	}

	const updatePatch = {
		source_sha256: sourceSha256,
		translated_summary: translatedSummary,
		is_machine_translated: input.isMachineTranslated,
		provider_label: cleanedProvider
	};

	const updated = await supabase
		.from('project_summary_translations')
		.update(updatePatch)
		.eq('project_id', input.projectId)
		.eq('target_language', targetLanguage)
		.select('id')
		.maybeSingle();

	if (updated.error) {
		console.error(updated.error);
		return 'error';
	}
	if (updated.data) return 'saved';

	const inserted = await supabase.from('project_summary_translations').insert({
		project_id: input.projectId,
		target_language: targetLanguage,
		...updatePatch
	});
	if (inserted.error) {
		console.error(inserted.error);
		return 'error';
	}
	return 'saved';
}

/** Delete a saved translated summary by its row id. */
export async function deleteProjectSummaryTranslation(
	translationId: string
): Promise<'deleted' | 'error'> {
	if (!supabase || !isUuid(translationId)) return 'error';
	const { error } = await supabase
		.from('project_summary_translations')
		.delete()
		.eq('id', translationId);
	if (error) {
		console.error(error);
		return 'error';
	}
	return 'deleted';
}

/** Request an automated draft translation from the quiet-when-unset Edge Function. */
export async function requestMachineSummaryTranslation(
	projectId: string,
	targetLanguage: string
): Promise<RequestMachineTranslationResult> {
	if (!supabaseConfigured || !isUuid(projectId)) return { status: 'not_configured' };
	const normalizedTarget = normalizeLanguageCode(targetLanguage);
	if (!normalizedTarget) return { status: 'error' };

	try {
		const session = supabase ? (await supabase.auth.getSession()).data.session : null;
		const token = session?.access_token ?? PUBLIC_SUPABASE_ANON_KEY;
		const response = await fetch(`${supabaseUrl}/functions/v1/translate-summary`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token}`
			},
			body: JSON.stringify({
				project_id: projectId,
				target_language: normalizedTarget
			})
		});
		const body = (await response.json().catch(() => null)) as {
			ok?: boolean;
			cached?: boolean;
			error?: string;
			translation?: ProjectSummaryTranslation;
		} | null;

		if (response.ok && body?.ok && body.translation) {
			return {
				status: 'generated',
				translation: body.translation,
				cached: body.cached === true
			};
		}
		if (response.status === 503 || body?.error === 'translation_not_configured') {
			return { status: 'not_configured' };
		}
		if (body?.error === 'empty_summary') return { status: 'empty_summary' };
		if (body?.error === 'same_language') return { status: 'same_language' };
		if (response.status === 409 || body?.error === 'project_halted') return { status: 'halted' };
		if (response.status === 403 || body?.error === 'forbidden') return { status: 'forbidden' };
		return { status: 'error' };
	} catch (error) {
		console.error(error);
		return { status: 'error' };
	}
}
