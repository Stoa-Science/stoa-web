// apps/web/src/lib/osf.ts
import { isSafeHttpUrl, type OsfImportedFile } from '@stoa/types';
import { supabase } from '#lib/supabase.ts';

export interface OsfImportIntent {
	state: string;
	projectId: string;
}

export interface OsfNodeChoice {
	id: string;
	title: string;
}

export type PublicOsfLookupError =
	'invalid_node' | 'not_found' | 'private_node' | 'rate_limited' | 'error';

const storageKey = 'stoa.osf.import';
const OSF_NODE_ID_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;
const OSF_SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;
const OSF_RESERVED_SEGMENTS = new Set([
	'api',
	'collections',
	'dashboard',
	'institutions',
	'login',
	'logout',
	'meetings',
	'myprojects',
	'preprints',
	'profile',
	'register',
	'registries',
	'search',
	'settings',
	'support',
	'v2'
]);

/** Parse either a raw OSF node id or an osf.io / api.osf.io project URL. */
export function parseOsfNodeInput(raw: string | null | undefined): string | null {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (trimmed.length === 0) return null;

	if (!trimmed.includes('/') && !trimmed.includes(':') && !trimmed.includes('.')) {
		return OSF_NODE_ID_PATTERN.test(trimmed) ? trimmed : null;
	}

	const prefixed = /^(?:www\.|api\.)?osf\.io\//i.test(trimmed) ? `https://${trimmed}` : trimmed;
	let url: URL;
	try {
		url = new URL(prefixed);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' || url.username || url.password) return null;

	const host = url.hostname.toLowerCase();
	const segments = url.pathname.split('/').filter(Boolean);
	if (segments.length === 0) return null;

	if (host === 'osf.io' || host === 'www.osf.io') {
		const candidate = segments[0];
		if (!candidate || OSF_RESERVED_SEGMENTS.has(candidate.toLowerCase())) return null;
		return OSF_NODE_ID_PATTERN.test(candidate) ? candidate : null;
	}

	if (host === 'api.osf.io') {
		if (segments[0]?.toLowerCase() !== 'v2' || segments[1]?.toLowerCase() !== 'nodes') return null;
		const candidate = segments[2];
		if (!candidate) return null;
		return OSF_NODE_ID_PATTERN.test(candidate) ? candidate : null;
	}

	return null;
}

/** Return a safe single-segment OSF node id, or null for unsafe values. */
export function safeOsfNodeId(nodeId: string | null | undefined): string | null {
	if (typeof nodeId !== 'string') return null;
	const trimmed = nodeId.trim();
	if (trimmed.length === 0 || trimmed === '.' || trimmed === '..') return null;
	if (!OSF_SAFE_SEGMENT.test(trimmed)) return null;
	return trimmed;
}

/** Build a safe canonical https://osf.io/<node_id>/ URL, or null for unsafe values. */
export function buildOsfNodeUrl(nodeId: string | null | undefined): string | null {
	const safe = safeOsfNodeId(nodeId);
	if (!safe) return null;
	return `https://osf.io/${encodeURIComponent(safe)}/`;
}

export function parseOsfIntent(raw: string | null): OsfImportIntent | null {
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw) as { state?: unknown; projectId?: unknown };
		if (typeof parsed.state !== 'string' || typeof parsed.projectId !== 'string') return null;
		if (parsed.state.length === 0 || parsed.projectId.length === 0) return null;
		return { state: parsed.state, projectId: parsed.projectId };
	} catch {
		return null;
	}
}

export function saveOsfIntent(intent: OsfImportIntent): void {
	sessionStorage.setItem(storageKey, JSON.stringify(intent));
}

export function readOsfIntent(): OsfImportIntent | null {
	return parseOsfIntent(sessionStorage.getItem(storageKey));
}

export function clearOsfIntent(): void {
	sessionStorage.removeItem(storageKey);
}

type InvokeResult =
	| {
			ok: true;
			authorize_url?: string;
			access_token?: string;
			node?: OsfNodeChoice;
			nodes?: OsfNodeChoice[];
			files?: OsfImportedFile[];
	  }
	| { ok: false; error?: string };

async function invoke(body: Record<string, string>): Promise<InvokeResult> {
	if (!supabase) return { ok: false, error: 'missing' };
	const { data, error } = await supabase.functions.invoke('osf-import', { body });
	if (error || !data || typeof data !== 'object') return { ok: false, error: 'osf_unreachable' };
	return data as InvokeResult;
}

export async function fetchPublicOsfNode(
	input: string
): Promise<
	| { ok: true; node: OsfNodeChoice; files: OsfImportedFile[] }
	| { ok: false; error: PublicOsfLookupError }
> {
	const parsed = parseOsfNodeInput(input);
	if (!parsed) return { ok: false, error: 'invalid_node' };
	const result = await invoke({ action: 'public_node', node_id: parsed });
	if (result.ok && result.node && typeof result.node.id === 'string') {
		return {
			ok: true,
			node: result.node,
			files: result.files ?? []
		};
	}
	if (!result.ok) {
		if (
			result.error === 'invalid_node' ||
			result.error === 'not_found' ||
			result.error === 'private_node' ||
			result.error === 'rate_limited'
		) {
			return { ok: false, error: result.error };
		}
	}
	return { ok: false, error: 'error' };
}

export async function startOsfImport(
	redirectUri: string,
	state: string
): Promise<
	{ ok: true; authorizeUrl: string } | { ok: false; error: 'osf_not_configured' | 'error' }
> {
	const result = await invoke({ action: 'authorize', redirect_uri: redirectUri, state });
	if (result.ok && isSafeHttpUrl(result.authorize_url)) {
		return { ok: true, authorizeUrl: result.authorize_url };
	}
	if (!result.ok && result.error === 'osf_not_configured') {
		return { ok: false, error: 'osf_not_configured' };
	}
	return { ok: false, error: 'error' };
}

export async function exchangeOsfCode(
	redirectUri: string,
	code: string
): Promise<
	| { ok: true; accessToken: string; nodes: OsfNodeChoice[] }
	| { ok: false; error: 'rate_limited' | 'error' }
> {
	const result = await invoke({ action: 'exchange', redirect_uri: redirectUri, code });
	if (result.ok && result.access_token) {
		return { ok: true, accessToken: result.access_token, nodes: result.nodes ?? [] };
	}
	if (!result.ok && result.error === 'rate_limited') return { ok: false, error: 'rate_limited' };
	return { ok: false, error: 'error' };
}

export interface ExistingOsfFileRow {
	id: string;
	osf_file_id: string;
	name: string;
	path: string;
	size_bytes: number | null;
	modified_at: string | null;
}

export interface OsfFileSyncPlan {
	toInsert: OsfImportedFile[];
	toUpdate: {
		id: string;
		patch: Pick<OsfImportedFile, 'name' | 'path' | 'size_bytes' | 'modified_at'>;
	}[];
	toDeleteIds: string[];
}

function sameTimestamp(left: string | null, right: string | null): boolean {
	if (left === right) return true;
	if (!left || !right) return false;
	const a = Date.parse(left);
	const b = Date.parse(right);
	if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
	return a === b;
}

/**
 * Diff linked OSF files into inserts, column-only updates, and stale deletes.
 * Avoids PostgREST upsert so column-level UPDATE grants on osf_files stay strict.
 */
export function planOsfFileSync(
	existing: readonly ExistingOsfFileRow[],
	incoming: readonly OsfImportedFile[]
): OsfFileSyncPlan {
	const deduped = new Map<string, OsfImportedFile>();
	for (const file of incoming) {
		deduped.set(file.osf_file_id, file);
	}

	const existingByFileId = new Map<string, ExistingOsfFileRow>();
	for (const row of existing) {
		existingByFileId.set(row.osf_file_id, row);
	}

	const toInsert: OsfImportedFile[] = [];
	const toUpdate: OsfFileSyncPlan['toUpdate'] = [];

	for (const file of deduped.values()) {
		const current = existingByFileId.get(file.osf_file_id);
		if (!current) {
			toInsert.push(file);
			continue;
		}
		const changed =
			current.name !== file.name ||
			current.path !== file.path ||
			current.size_bytes !== file.size_bytes ||
			!sameTimestamp(current.modified_at, file.modified_at);
		if (changed) {
			toUpdate.push({
				id: current.id,
				patch: {
					name: file.name,
					path: file.path,
					size_bytes: file.size_bytes,
					modified_at: file.modified_at
				}
			});
		}
	}

	const toDeleteIds = existing.filter((row) => !deduped.has(row.osf_file_id)).map((row) => row.id);

	return { toInsert, toUpdate, toDeleteIds };
}

export async function loadOsfFiles(
	accessToken: string,
	nodeId: string
): Promise<
	{ ok: true; files: OsfImportedFile[] } | { ok: false; error: 'rate_limited' | 'error' }
> {
	const result = await invoke({ action: 'files', access_token: accessToken, node_id: nodeId });
	if (result.ok) return { ok: true, files: result.files ?? [] };
	if (result.error === 'rate_limited') return { ok: false, error: 'rate_limited' };
	return { ok: false, error: 'error' };
}
