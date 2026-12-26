// apps/web/src/lib/pwa-cache.ts
export const SHELL_CACHE_PREFIX = 'stoa-shell-';
export const SHELL_PATH = '/';

export type FetchStrategy = 'ignore' | 'cache-first' | 'network-first-shell' | 'network-only';

interface ManifestEntry {
	path: string;
}

const EXCLUDED_STATIC_PATHS = new Set([
	'/_headers',
	'/_redirects',
	'/service-worker.js',
	'/404.html'
]);
const NETWORK_ONLY_NAV_PREFIXES = ['/auth/', '/osf/'];

export function shellCacheName(version: string): string {
	return `${SHELL_CACHE_PREFIX}${version.trim() || 'dev'}`;
}

export function normalizeAssetPath(rawPath: string): string {
	return rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
}

export function isPrecacheableStaticAsset(rawPath: string): boolean {
	const path = normalizeAssetPath(rawPath);
	if (EXCLUDED_STATIC_PATHS.has(path)) return false;
	return !path.split('/').some((segment) => segment.startsWith('.'));
}

export function buildPrecacheList(
	immutable: ReadonlyArray<ManifestEntry>,
	assets: ReadonlyArray<ManifestEntry>,
	prerendered: ReadonlyArray<ManifestEntry>
): string[] {
	const seen = new Set<string>([SHELL_PATH]);

	for (const entry of immutable) {
		seen.add(normalizeAssetPath(entry.path));
	}
	for (const entry of prerendered) {
		seen.add(normalizeAssetPath(entry.path));
	}
	for (const entry of assets) {
		if (isPrecacheableStaticAsset(entry.path)) {
			seen.add(normalizeAssetPath(entry.path));
		}
	}

	return [...seen];
}

export interface ClassifyRequestInput {
	method: string;
	url: string;
	origin: string;
	mode: string;
	precachedPaths: ReadonlySet<string>;
}

export function classifyRequest(input: ClassifyRequestInput): FetchStrategy {
	if (input.method !== 'GET') return 'ignore';

	let parsed: URL;
	try {
		parsed = new URL(input.url);
	} catch {
		return 'ignore';
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'ignore';
	if (parsed.origin !== input.origin) return 'ignore';
	if (parsed.pathname === '/service-worker.js') return 'ignore';

	const isNavigate = input.mode === 'navigate';
	if (
		input.precachedPaths.has(parsed.pathname) &&
		!(isNavigate && parsed.pathname === SHELL_PATH)
	) {
		return 'cache-first';
	}

	if (isNavigate) {
		if (NETWORK_ONLY_NAV_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix))) {
			return 'network-only';
		}
		return 'network-first-shell';
	}

	return 'network-only';
}
