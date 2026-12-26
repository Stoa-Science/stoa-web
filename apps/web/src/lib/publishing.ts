// apps/web/src/lib/publishing.ts
import { PUBLIC_SUPABASE_ANON_KEY } from '$app/env/public';
import {
	isSafeHttpUrl,
	isUuid,
	type ArtifactKind,
	type ProjectLicense,
	type PublishedArtifact,
	type PublishingStatus,
	type TakedownState
} from '@stoa/types';
import { supabase, supabaseConfigured, supabaseUrl } from '#lib/supabase.ts';

const MAX_PATH_LENGTH = 240;
const MAX_FILENAME_LENGTH = 180;
const MAX_EXTENSION_LENGTH = 16;
const UNSAFE_FILENAME_CHARS = /[^A-Za-z0-9._-]+/g;

const PUBLISHED_ARTIFACT_COLUMNS =
	'id, project_id, commit_hash, path, oid, size_bytes, declared_mime, kind, license, language_code, takedown_state, takedown_notice, created_at';

/** Quiet defaults matching server defaults when publishing is not configured. */
export const DEFAULT_PUBLISHING_STATUS: PublishingStatus = {
	enabled: false,
	moderation_enabled: false,
	web_upload_max_bytes: 104_857_600,
	desktop_upload_max_bytes: 5_368_709_120,
	project_quota_bytes: 1_073_741_824
};

export type UploadStage = 'hashing' | 'preparing' | 'uploading' | 'verifying';

export type PublishArtifactResult =
	| {
			status: 'published';
			artifact: PublishedArtifact;
			commitHash: string;
			carriedForwardCount: number;
	  }
	| { status: 'empty_file' }
	| { status: 'too_large'; maxBytes: number }
	| { status: 'quota_exceeded' }
	| { status: 'license_required' }
	| { status: 'locked' }
	| { status: 'halted' }
	| { status: 'taken_down' }
	| { status: 'not_set_up' }
	| { status: 'sign_in' }
	| { status: 'forbidden' }
	| { status: 'error' };

export type ArtifactDownloadResult =
	| {
			status: 'ready';
			url: string;
			filename: string;
			sizeBytes: number;
			sha256: string;
			expiresAt: string;
	  }
	| { status: 'unavailable'; takedownState: TakedownState | null; takedownNotice: string | null }
	| { status: 'halted' }
	| { status: 'not_set_up' }
	| { status: 'error' };

function positiveInt(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function toHex(bytes: Uint8Array): string {
	let hex = '';
	for (const byte of bytes) {
		hex += byte.toString(16).padStart(2, '0');
	}
	return hex;
}

/** Quiet capability probe. Missing functions or network failures disable upload UI cleanly. */
export async function readPublishingStatus(): Promise<PublishingStatus> {
	if (!supabaseConfigured) return DEFAULT_PUBLISHING_STATUS;
	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/publishing-status`, {
			headers: {
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${PUBLIC_SUPABASE_ANON_KEY}`
			}
		});
		if (!response.ok) return DEFAULT_PUBLISHING_STATUS;
		const body = (await response.json().catch(() => null)) as Partial<PublishingStatus> | null;
		return {
			enabled: body?.enabled === true,
			moderation_enabled: body?.moderation_enabled === true,
			web_upload_max_bytes: positiveInt(
				body?.web_upload_max_bytes,
				DEFAULT_PUBLISHING_STATUS.web_upload_max_bytes
			),
			desktop_upload_max_bytes: positiveInt(
				body?.desktop_upload_max_bytes,
				DEFAULT_PUBLISHING_STATUS.desktop_upload_max_bytes
			),
			project_quota_bytes: positiveInt(
				body?.project_quota_bytes,
				DEFAULT_PUBLISHING_STATUS.project_quota_bytes
			)
		};
	} catch (error) {
		console.error(error);
		return DEFAULT_PUBLISHING_STATUS;
	}
}

/** Compute lowercase SHA-256 hex digest of bytes using Web Crypto. */
export async function sha256HexFromBytes(bytes: Uint8Array): Promise<string | null> {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) return null;
	try {
		const copy = new Uint8Array(bytes.byteLength);
		copy.set(bytes);
		const digest = await subtle.digest('SHA-256', copy.buffer);
		return toHex(new Uint8Array(digest));
	} catch (error) {
		console.error(error);
		return null;
	}
}

/** Compute lowercase SHA-256 hex digest of a Blob or File. */
export async function sha256HexFromBlob(blob: Blob): Promise<string | null> {
	if (blob.size <= 0) return null;
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) return null;
	try {
		const buffer = await blob.arrayBuffer();
		const digest = await subtle.digest('SHA-256', buffer);
		return toHex(new Uint8Array(digest));
	} catch (error) {
		console.error(error);
		return null;
	}
}

/**
 * Validate and normalize a relative artifact path matching server-side rules.
 * Returns `null` if the path contains traversal segments, control characters, or exceeds 240 chars.
 */
export function sanitizeClientPath(raw: string): string | null {
	if (typeof raw !== 'string') return null;
	const normalized = raw
		.replaceAll('\\', '/')
		.trim()
		.replace(/^\/+/, '')
		.replace(/\/+$/, '')
		.replace(/\/{2,}/g, '/');
	if (normalized.length === 0 || normalized.length > MAX_PATH_LENGTH) return null;
	if (hasControlChar(normalized)) return null;
	const parts = normalized.split('/');
	for (const part of parts) {
		if (part.length === 0 || part === '.' || part === '..') return null;
	}
	return normalized;
}

/** Build a safe repo-relative path for a researcher's uploaded dataset or supplement file. */
export function datasetPathForFilename(
	filename: string,
	kind: 'dataset' | 'supplement' = 'dataset'
): string {
	const folder = kind === 'supplement' ? 'supplements' : 'datasets';
	const segments = filename.split(/[\\/]+/);
	const rawBase = segments.at(-1) ?? '';
	const cleaned = rawBase
		.replace(UNSAFE_FILENAME_CHARS, '-')
		.replace(/-+\./g, '.')
		.replace(/^[.-]+/, '')
		.replace(/[.-]+$/, '');
	const safeName = cleaned.length > 0 ? truncateFilename(cleaned, MAX_FILENAME_LENGTH) : 'file.bin';
	return `${folder}/${safeName}`;
}

const ARTIFACT_KIND_ORDER: Record<ArtifactKind, number> = {
	manuscript: 0,
	dataset: 1,
	supplement: 2
};

function sortArtifactsDeterministically(items: PublishedArtifact[]): PublishedArtifact[] {
	return [...items].sort((left, right) => {
		const byKind = ARTIFACT_KIND_ORDER[left.kind] - ARTIFACT_KIND_ORDER[right.kind];
		if (byKind !== 0) return byKind;
		const byPath = left.path.localeCompare(right.path);
		if (byPath !== 0) return byPath;
		return right.created_at.localeCompare(left.created_at);
	});
}

function isModeratedArtifact(artifact: PublishedArtifact): boolean {
	return artifact.takedown_state === 'taken_down' || artifact.takedown_state === 'under_review';
}

/**
 * Partition cumulative published artifacts into the latest revision's manifest
 * (plus any moderated tombstones from earlier revisions) and genuinely distinct
 * earlier file versions, eliminating identical carried-forward duplicates from
 * the primary list while keeping all historical versions accessible.
 */
export function partitionPublishedArtifacts(
	artifacts: readonly PublishedArtifact[],
	revisions: readonly { commit_hash: string; created_at: string }[] = []
): { current: PublishedArtifact[]; earlier: PublishedArtifact[] } {
	if (artifacts.length === 0) return { current: [], earlier: [] };

	const commitsWithArtifacts = new Set(artifacts.map((artifact) => artifact.commit_hash));
	let latestCommitHash: string | null = null;
	if (revisions.length > 0) {
		const ordered = [...revisions].sort((a, b) => a.created_at.localeCompare(b.created_at));
		for (let idx = ordered.length - 1; idx >= 0; idx -= 1) {
			if (commitsWithArtifacts.has(ordered[idx].commit_hash)) {
				latestCommitHash = ordered[idx].commit_hash;
				break;
			}
		}
	}
	if (!latestCommitHash) {
		const newest = [...artifacts].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
		latestCommitHash = newest?.commit_hash ?? null;
	}

	const currentRows: PublishedArtifact[] = [];
	const currentKeys = new Set<string>();
	for (const artifact of artifacts) {
		if (artifact.commit_hash === latestCommitHash) {
			currentRows.push(artifact);
			currentKeys.add(`${artifact.path}\0${artifact.oid}`);
		}
	}

	const earlierRows: PublishedArtifact[] = [];
	for (const artifact of artifacts) {
		if (artifact.commit_hash === latestCommitHash) continue;
		const key = `${artifact.path}\0${artifact.oid}`;
		if (isModeratedArtifact(artifact) && !currentKeys.has(key)) {
			currentRows.push(artifact);
			currentKeys.add(key);
			continue;
		}
		if (currentKeys.has(key)) continue;
		earlierRows.push(artifact);
	}

	return {
		current: sortArtifactsDeterministically(currentRows),
		earlier: earlierRows.sort((a, b) => b.created_at.localeCompare(a.created_at))
	};
}

/** Extract display filename from an artifact path. */
export function artifactBasename(path: string): string {
	const clean = path.replaceAll('\\', '/').replace(/\/+$/, '');
	const lastSlash = clean.lastIndexOf('/');
	const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
	return base.length > 0 ? base : 'download';
}

function hasControlChar(value: string): boolean {
	for (let i = 0; i < value.length; i += 1) {
		const code = value.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
}

function truncateFilename(name: string, max: number): string {
	if (name.length <= max) return name;
	const dot = name.lastIndexOf('.');
	const extension = dot > 0 && name.length - dot <= MAX_EXTENSION_LENGTH ? name.slice(dot) : '';
	const stem = name.slice(0, name.length - extension.length);
	const room = Math.max(1, max - extension.length);
	return `${stem.slice(0, room)}${extension}`;
}

/** List published artifacts for a project, newest first. */
export async function listPublishedArtifacts(
	projectId: string,
	fallback: string
): Promise<PublishedArtifact[]> {
	if (!supabase || !supabaseConfigured || !isUuid(projectId)) return [];
	const { data, error } = await supabase
		.from('published_artifacts')
		.select(PUBLISHED_ARTIFACT_COLUMNS)
		.eq('project_id', projectId)
		.order('created_at', { ascending: false });
	if (error) {
		console.error(error.message);
		throw new Error(fallback);
	}
	return (data ?? []).map((row) => ({
		...(row as PublishedArtifact),
		size_bytes: Number(row.size_bytes)
	}));
}

export interface PublishArtifactInput {
	projectId: string;
	file: Blob;
	path: string;
	kind: ArtifactKind;
	declaredMime?: string | null;
	license?: ProjectLicense | null;
	languageCode?: string | null;
	commitSummary?: string | null;
	webUploadMaxBytes?: number;
	onStage?: (stage: UploadStage) => void;
}

/**
 * Publish a file from the browser: check size before hashing, request upload intent,
 * PUT bytes directly to object storage if new, and finalize server-side integrity checks.
 */
export async function publishArtifactFile(
	input: PublishArtifactInput
): Promise<PublishArtifactResult> {
	if (!supabase || !supabaseConfigured) return { status: 'not_set_up' };
	if (!isUuid(input.projectId)) return { status: 'error' };
	const cleanPath = sanitizeClientPath(input.path);
	if (!cleanPath) return { status: 'error' };
	if (!Number.isSafeInteger(input.file.size) || input.file.size < 1) {
		return { status: 'empty_file' };
	}

	const maxBytes = input.webUploadMaxBytes ?? DEFAULT_PUBLISHING_STATUS.web_upload_max_bytes;
	if (input.file.size > maxBytes) {
		return { status: 'too_large', maxBytes };
	}

	const { data: sessionData } = await supabase.auth.getSession();
	const token = sessionData.session?.access_token;
	if (!token) return { status: 'sign_in' };

	input.onStage?.('hashing');
	const sha256 = await sha256HexFromBlob(input.file);
	if (!sha256) return { status: 'error' };

	const authHeaders = {
		'content-type': 'application/json',
		apikey: PUBLIC_SUPABASE_ANON_KEY,
		authorization: `Bearer ${token}`
	};

	try {
		input.onStage?.('preparing');
		const intentRes = await fetch(`${supabaseUrl}/functions/v1/upload-intent`, {
			method: 'POST',
			headers: authHeaders,
			body: JSON.stringify({
				project_id: input.projectId,
				path: cleanPath,
				kind: input.kind,
				sha256,
				size_bytes: input.file.size,
				declared_mime: input.declaredMime ?? (input.file.type || null),
				client_kind: 'web'
			})
		});

		if (intentRes.status === 404 || intentRes.status === 503) return { status: 'not_set_up' };
		const intentBody = (await intentRes.json().catch(() => null)) as {
			ok?: boolean;
			error?: string;
			max_bytes?: number;
			upload_id?: string;
			deduped?: boolean;
			upload_url?: string;
			required_headers?: Record<string, string>;
		} | null;

		if (!intentRes.ok || !intentBody?.ok || typeof intentBody.upload_id !== 'string') {
			return mapPublishError(intentRes.status, intentBody?.error, intentBody?.max_bytes, maxBytes);
		}

		if (intentBody.deduped !== true) {
			if (!isSafeHttpUrl(intentBody.upload_url) || !intentBody.required_headers) {
				return { status: 'error' };
			}
			input.onStage?.('uploading');
			const putRes = await fetch(intentBody.upload_url, {
				method: 'PUT',
				headers: intentBody.required_headers,
				body: input.file
			});
			if (!putRes.ok) return { status: 'error' };
		}

		input.onStage?.('verifying');
		const finalizeRes = await fetch(`${supabaseUrl}/functions/v1/upload-finalize`, {
			method: 'POST',
			headers: authHeaders,
			body: JSON.stringify({
				upload_id: intentBody.upload_id,
				...(input.license ? { license: input.license } : {}),
				...(input.languageCode ? { language_code: input.languageCode } : {}),
				...(input.commitSummary ? { commit_summary: input.commitSummary } : {})
			})
		});

		if (finalizeRes.status === 404 || finalizeRes.status === 503) return { status: 'not_set_up' };
		const finalizeBody = (await finalizeRes.json().catch(() => null)) as {
			ok?: boolean;
			error?: string;
			artifact?: PublishedArtifact;
			commit_hash?: string;
			carried_forward_count?: number;
		} | null;

		if (
			!finalizeRes.ok ||
			!finalizeBody?.ok ||
			!finalizeBody.artifact ||
			typeof finalizeBody.commit_hash !== 'string'
		) {
			return mapPublishError(finalizeRes.status, finalizeBody?.error, undefined, maxBytes);
		}

		return {
			status: 'published',
			artifact: {
				...finalizeBody.artifact,
				size_bytes: Number(finalizeBody.artifact.size_bytes)
			},
			commitHash: finalizeBody.commit_hash,
			carriedForwardCount:
				typeof finalizeBody.carried_forward_count === 'number' &&
				Number.isSafeInteger(finalizeBody.carried_forward_count) &&
				finalizeBody.carried_forward_count >= 0
					? finalizeBody.carried_forward_count
					: 0
		};
	} catch (error) {
		console.error(error);
		return { status: 'error' };
	}
}

function mapPublishError(
	httpStatus: number,
	code: string | undefined,
	serverMaxBytes: number | undefined,
	fallbackMaxBytes: number
): PublishArtifactResult {
	if (code === 'publishing_disabled' || httpStatus === 503) return { status: 'not_set_up' };
	if (code === 'sign_in' || httpStatus === 401) return { status: 'sign_in' };
	if (code === 'forbidden' || httpStatus === 403) return { status: 'forbidden' };
	if (code === 'file_too_large') {
		return { status: 'too_large', maxBytes: positiveInt(serverMaxBytes, fallbackMaxBytes) };
	}
	if (code === 'quota_exceeded') return { status: 'quota_exceeded' };
	if (code === 'license_required') return { status: 'license_required' };
	if (code === 'license_locked' || code === 'language_locked') return { status: 'locked' };
	if (code === 'project_halted') return { status: 'halted' };
	if (code === 'artifact_taken_down') return { status: 'taken_down' };
	return { status: 'error' };
}

/**
 * Request a short-lived signed download URL via POST with optional Bearer header.
 * Never passes session tokens in query strings.
 */
export async function requestArtifactDownload(artifactId: string): Promise<ArtifactDownloadResult> {
	if (!supabaseConfigured) return { status: 'not_set_up' };
	if (!isUuid(artifactId)) return { status: 'error' };

	let token: string | null = null;
	if (supabase) {
		const { data } = await supabase.auth.getSession();
		token = data.session?.access_token ?? null;
	}

	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/artifact-url`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token ?? PUBLIC_SUPABASE_ANON_KEY}`
			},
			body: JSON.stringify({ artifact_id: artifactId })
		});

		if (response.status === 404 || response.status === 503) return { status: 'not_set_up' };
		const body = (await response.json().catch(() => null)) as {
			ok?: boolean;
			error?: string;
			url?: string;
			filename?: string;
			size_bytes?: number;
			sha256?: string;
			expires_at?: string;
			takedown_state?: TakedownState;
			takedown_notice?: string | null;
		} | null;

		if (body?.error === 'publishing_disabled') return { status: 'not_set_up' };
		if (body?.error === 'project_halted') return { status: 'halted' };
		if (body?.error === 'artifact_unavailable' || response.status === 451) {
			return {
				status: 'unavailable',
				takedownState: body?.takedown_state ?? null,
				takedownNotice: typeof body?.takedown_notice === 'string' ? body.takedown_notice : null
			};
		}
		if (
			response.ok &&
			body?.ok === true &&
			isSafeHttpUrl(body.url) &&
			typeof body.filename === 'string'
		) {
			return {
				status: 'ready',
				url: body.url,
				filename: body.filename,
				sizeBytes: positiveInt(body.size_bytes, 0),
				sha256: typeof body.sha256 === 'string' ? body.sha256 : '',
				expiresAt: typeof body.expires_at === 'string' ? body.expires_at : ''
			};
		}
		return { status: 'error' };
	} catch (error) {
		console.error(error);
		return { status: 'error' };
	}
}
