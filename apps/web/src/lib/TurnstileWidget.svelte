<!-- apps/web/src/lib/TurnstileWidget.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import * as m from '#lib/paraglide/messages.js';

	interface TurnstileParams {
		sitekey: string;
		callback: (token: string) => void;
		'expired-callback': () => void;
		'error-callback': () => void;
		theme?: 'light' | 'dark' | 'auto';
		size?: 'compact' | 'normal' | 'flexible';
		appearance?: 'always' | 'execute' | 'render';
	}

	interface TurnstileApi {
		render: (container: HTMLElement, params: TurnstileParams) => string;
		reset: (widgetId: string) => void;
		remove: (widgetId: string) => void;
	}

	interface TurnstileWindow extends Window {
		turnstile?: TurnstileApi;
	}

	let { siteKey, onToken }: { siteKey: string; onToken: (token: string | null) => void } = $props();

	const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

	/** Shared across all widget instances so api.js is only ever fetched once. */
	let scriptLoad: Promise<void> | null = null;

	function loadScript(): Promise<void> {
		if (scriptLoad) return scriptLoad;
		scriptLoad = new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = SCRIPT_SRC;
			script.async = true;
			script.defer = true;
			script.onload = () => resolve();
			script.onerror = () => {
				scriptLoad = null;
				reject(new Error('Turnstile script failed to load'));
			};
			document.head.append(script);
		});
		return scriptLoad;
	}

	let container = $state<HTMLElement | null>(null);
	let widgetId = $state<string | null>(null);
	let loadFailed = $state(false);

	function turnstile(): TurnstileApi | null {
		return (window as TurnstileWindow).turnstile ?? null;
	}

	/** Clear the rendered widget and ask the parent to forget the token. */
	export function reset(): void {
		const api = turnstile();
		if (api && widgetId !== null) {
			try {
				api.reset(widgetId);
			} catch (caught) {
				console.error(caught);
			}
		}
		onToken(null);
	}

	onMount(() => {
		if (!container || !siteKey) return;
		let cancelled = false;

		void (async () => {
			try {
				if (!turnstile()) {
					await loadScript();
				}
				if (cancelled) return;
				const api = turnstile();
				if (!api) throw new Error('Turnstile API unavailable');
				widgetId = api.render(container as HTMLElement, {
					sitekey: siteKey,
					callback: (token) => {
						if (!cancelled) onToken(token);
					},
					'expired-callback': () => {
						if (!cancelled) onToken(null);
					},
					'error-callback': () => {
						if (!cancelled) onToken(null);
					}
				});
			} catch (caught) {
				console.error(caught);
				if (!cancelled) loadFailed = true;
			}
		})();

		return () => {
			cancelled = true;
			const api = turnstile();
			if (api && widgetId !== null) {
				try {
					api.remove(widgetId);
				} catch (caught) {
					console.error(caught);
				}
			}
			widgetId = null;
		};
	});
</script>

{#if siteKey}
	<div bind:this={container} class="min-h-16" data-testid="turnstile-widget"></div>
	{#if loadFailed}
		<p class="mt-2 text-sm text-error" role="alert" data-testid="turnstile-error">
			{m.captcha_load_error()}
		</p>
	{/if}
{/if}
