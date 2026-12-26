// apps/web/src/lib/pwa-cache.spec.ts
import { describe, expect, it } from 'vitest';
import {
	buildPrecacheList,
	classifyRequest,
	isPrecacheableStaticAsset,
	normalizeAssetPath,
	shellCacheName
} from './pwa-cache.ts';

const origin = 'https://stoa.example';

describe('shellCacheName', () => {
	it('uses the provided version', () => {
		expect(shellCacheName('123')).toBe('stoa-shell-123');
	});

	it('falls back to dev for an empty version', () => {
		expect(shellCacheName('')).toBe('stoa-shell-dev');
		expect(shellCacheName('   ')).toBe('stoa-shell-dev');
	});
});

describe('normalizeAssetPath', () => {
	it('adds a leading slash when missing', () => {
		expect(normalizeAssetPath('icons/icon.svg')).toBe('/icons/icon.svg');
	});

	it('preserves an existing leading slash', () => {
		expect(normalizeAssetPath('/icons/icon.svg')).toBe('/icons/icon.svg');
	});
});

describe('isPrecacheableStaticAsset', () => {
	it('rejects Cloudflare control files', () => {
		expect(isPrecacheableStaticAsset('/_headers')).toBe(false);
		expect(isPrecacheableStaticAsset('_headers')).toBe(false);
		expect(isPrecacheableStaticAsset('/_redirects')).toBe(false);
	});

	it('rejects dotfiles in any path segment', () => {
		expect(isPrecacheableStaticAsset('/.well-known/security.txt')).toBe(false);
		expect(isPrecacheableStaticAsset('/icons/.DS_Store')).toBe(false);
	});

	it('rejects the service worker and 404 page', () => {
		expect(isPrecacheableStaticAsset('/service-worker.js')).toBe(false);
		expect(isPrecacheableStaticAsset('/404.html')).toBe(false);
	});

	it('accepts ordinary static assets', () => {
		expect(isPrecacheableStaticAsset('/icons/icon.svg')).toBe(true);
		expect(isPrecacheableStaticAsset('manifest.webmanifest')).toBe(true);
	});
});

describe('buildPrecacheList', () => {
	const immutable = [{ path: '_app/immutable/app.css' }];
	const assets = [
		{ path: 'icons/icon.svg' },
		{ path: '_headers' },
		{ path: '.env' },
		{ path: 'service-worker.js' }
	];
	const prerendered = [{ path: '/explore' }];

	it('always includes the root shell path', () => {
		expect(buildPrecacheList(immutable, assets, prerendered)).toContain('/');
	});

	it('includes normalized immutable and prerendered paths', () => {
		const result = buildPrecacheList(immutable, assets, prerendered);
		expect(result).toContain('/_app/immutable/app.css');
		expect(result).toContain('/explore');
	});

	it('includes precacheable static assets and excludes control files', () => {
		const result = buildPrecacheList(immutable, assets, prerendered);
		expect(result).toContain('/icons/icon.svg');
		expect(result).not.toContain('/_headers');
		expect(result).not.toContain('/.env');
		expect(result).not.toContain('/service-worker.js');
	});

	it('deduplicates repeated paths', () => {
		const result = buildPrecacheList(
			[{ path: '/a.css' }],
			[{ path: 'a.css' }],
			[{ path: '/a.css' }]
		);
		expect(result.filter((path) => path === '/a.css')).toHaveLength(1);
	});
});

describe('classifyRequest', () => {
	const precachedPaths = new Set(['/', '/_app/immutable/entry.js', '/icons/icon-192.png']);

	it('ignores cross-origin requests such as Supabase and escrow APIs', () => {
		expect(
			classifyRequest({
				method: 'GET',
				url: 'https://xyz.supabase.co/rest/v1/projects',
				origin,
				mode: 'cors',
				precachedPaths
			})
		).toBe('ignore');
	});

	it('ignores non-GET requests', () => {
		expect(
			classifyRequest({
				method: 'POST',
				url: `${origin}/explore`,
				origin,
				mode: 'cors',
				precachedPaths
			})
		).toBe('ignore');
	});

	it('ignores the service worker script itself', () => {
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/service-worker.js`,
				origin,
				mode: 'same-origin',
				precachedPaths
			})
		).toBe('ignore');
	});

	it('uses cache-first for precached immutable and static assets', () => {
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/_app/immutable/entry.js`,
				origin,
				mode: 'cors',
				precachedPaths
			})
		).toBe('cache-first');
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/icons/icon-192.png`,
				origin,
				mode: 'no-cors',
				precachedPaths
			})
		).toBe('cache-first');
	});

	it('uses network-first-shell for regular SPA navigations', () => {
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/`,
				origin,
				mode: 'navigate',
				precachedPaths
			})
		).toBe('network-first-shell');
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/explore`,
				origin,
				mode: 'navigate',
				precachedPaths
			})
		).toBe('network-first-shell');
	});

	it('keeps OAuth callback navigations network-only', () => {
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/auth/callback?code=abc`,
				origin,
				mode: 'navigate',
				precachedPaths
			})
		).toBe('network-only');
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/osf/callback?code=xyz`,
				origin,
				mode: 'navigate',
				precachedPaths
			})
		).toBe('network-only');
	});

	it('keeps non-precached same-origin non-navigate requests network-only', () => {
		expect(
			classifyRequest({
				method: 'GET',
				url: `${origin}/api/live`,
				origin,
				mode: 'cors',
				precachedPaths
			})
		).toBe('network-only');
	});
});
