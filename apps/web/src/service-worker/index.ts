// apps/web/src/service-worker/index.ts
import { version } from '$app/env';
import { assets, immutable, prerendered } from '$app/manifest';
import { self } from '$app/service-worker';
import {
	buildPrecacheList,
	classifyRequest,
	SHELL_CACHE_PREFIX,
	SHELL_PATH,
	shellCacheName
} from '../lib/pwa-cache.ts';

const cacheName = shellCacheName(version);
const precachedPaths = new Set<string>(buildPrecacheList(immutable, assets, prerendered));

interface SkipWaitingMessage {
	type?: unknown;
}

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(cacheName)
			.then((cache) => cache.addAll([...precachedPaths]))
			.then(() => undefined)
	);
});

self.addEventListener('message', (event) => {
	const data = event.data as SkipWaitingMessage | null | undefined;
	if (data && data.type === 'SKIP_WAITING') {
		void self.skipWaiting();
	}
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter((key) => key.startsWith(SHELL_CACHE_PREFIX) && key !== cacheName)
					.map((key) => caches.delete(key))
			);
			await self.clients.claim();
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const strategy = classifyRequest({
		method: event.request.method,
		url: event.request.url,
		origin: self.location.origin,
		mode: event.request.mode,
		precachedPaths
	});

	if (strategy === 'ignore' || strategy === 'network-only') return;

	if (strategy === 'cache-first') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(cacheName);
				const cached =
					(await cache.match(event.request)) ??
					(await cache.match(new URL(event.request.url).pathname));
				if (cached) return cached;

				const response = await fetch(event.request);
				if (response.ok && response.type === 'basic' && !response.redirected) {
					await cache.put(event.request, response.clone());
				}
				return response;
			})()
		);
		return;
	}

	event.respondWith(
		(async () => {
			try {
				const response = await fetch(event.request);
				const url = new URL(event.request.url);
				if (response.ok && !response.redirected && url.pathname === SHELL_PATH) {
					const cache = await caches.open(cacheName);
					await cache.put(SHELL_PATH, response.clone());
				}
				return response;
			} catch {
				const cache = await caches.open(cacheName);
				const cached = await cache.match(SHELL_PATH);
				return (
					cached ??
					new Response('Offline', {
						status: 503,
						statusText: 'Offline',
						headers: { 'Content-Type': 'text/plain; charset=utf-8' }
					})
				);
			}
		})()
	);
});
