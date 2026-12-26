<!-- apps/web/src/routes/+layout.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { Shell } from '@stoa/ui';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { PUBLIC_SOURCE_URL } from '$app/env/public';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { isProtectedRoute, sessionRequiresMfa } from '#lib/mfa.ts';
	import { isStaffRole } from '#lib/moderation.ts';
	import { SUPPORTED_UI_LOCALES, isUiLocale } from '#lib/i18n.ts';
	import { pwa } from '#lib/pwa.svelte.ts';
	import { queryClient } from '#lib/query.ts';
	import { resolveSourceUrl } from '#lib/source-link.ts';
	import * as m from '#lib/paraglide/messages.js';
	import { getLocale, setLocale } from '#lib/paraglide/runtime.js';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';
	import './layout.css';

	let { children }: LayoutProps = $props();

	const sourceUrl = resolveSourceUrl(PUBLIC_SOURCE_URL);
	const activeLocale = $derived(getLocale());
	const mfaPending = $derived(auth.ready && sessionRequiresMfa(auth.session));

	onMount(() => {
		void auth.start();
		return pwa.start();
	});

	$effect(() => {
		if (typeof document !== 'undefined') {
			document.documentElement.lang = activeLocale;
		}
	});

	$effect(() => {
		if (mfaPending && isProtectedRoute(page.url.pathname)) {
			void goto(resolve('/auth/mfa'));
		}
	});

	function onLocaleChange(event: Event) {
		const target = event.currentTarget;
		if (!(target instanceof HTMLSelectElement)) return;
		const next = target.value;
		if (isUiLocale(next) && next !== activeLocale) {
			void setLocale(next);
		}
	}

	const path = $derived(page.url.pathname);
	const signedIn = $derived(auth.session != null);

	function current(href: string): boolean {
		return path === href || path.startsWith(`${href}/`);
	}

	const items = $derived(
		signedIn
			? [
					{
						href: resolve('/explore'),
						label: m.nav_explore(),
						testId: 'nav-explore',
						current: current('/explore')
					},
					{
						href: resolve('/pools'),
						label: m.nav_pools(),
						testId: 'nav-pools',
						current: current('/pools')
					},
					{
						href: resolve('/dashboard'),
						label: m.nav_dashboard(),
						testId: 'nav-dashboard',
						current: current('/dashboard')
					},
					...(isStaffRole(auth.profile?.role)
						? [
								{
									href: resolve('/moderation'),
									label: m.nav_moderation(),
									testId: 'nav-moderation',
									current: current('/moderation')
								}
							]
						: [])
				]
			: [
					{
						href: resolve('/explore'),
						label: m.nav_explore(),
						testId: 'nav-explore',
						current: current('/explore')
					},
					{
						href: resolve('/pools'),
						label: m.nav_pools(),
						testId: 'nav-pools',
						current: current('/pools')
					},
					{
						href: resolve('/sign-in'),
						label: m.nav_sign_in(),
						testId: 'nav-sign-in',
						current: current('/sign-in')
					}
				]
	);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{m.document_title()}</title>
</svelte:head>

<QueryClientProvider client={queryClient}>
	<Shell
		brand={m.brand()}
		navLabel={m.nav_label()}
		skipLabel={m.skip_link()}
		{items}
		homeHref={resolve('/')}
		privacyHref={resolve('/legal/privacy')}
		privacyLabel={m.footer_privacy()}
		termsHref={resolve('/legal/terms')}
		termsLabel={m.footer_terms()}
		{signedIn}
	>
		{#snippet headerExtra()}
			<label class="flex items-center">
				<span class="sr-only">{m.locale_switcher_label()}</span>
				<select
					class="select-bordered select select-xs"
					aria-label={m.locale_switcher_aria()}
					value={activeLocale}
					data-testid="locale-switcher"
					onchange={onLocaleChange}
				>
					{#each SUPPORTED_UI_LOCALES as option (option.code)}
						<option value={option.code}>{option.nativeLabel}</option>
					{/each}
				</select>
			</label>
		{/snippet}
		{#snippet footerExtra()}
			{#if sourceUrl}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={sourceUrl} target="_blank" rel="noopener noreferrer" data-testid="footer-source">
					{m.footer_source()}
				</a>
			{/if}
			{#if pwa.canInstall}
				<button
					type="button"
					class="cursor-pointer underline-offset-4 hover:text-base-content hover:underline"
					disabled={pwa.installing}
					data-testid="pwa-install"
					onclick={() => void pwa.install()}
				>
					{m.pwa_install()}
				</button>
			{/if}
		{/snippet}
		{#if !pwa.online}
			<p class="mb-6 alert alert-info" role="status" data-testid="pwa-offline">
				{m.pwa_offline()}
			</p>
		{/if}
		{#if pwa.updateAvailable}
			<div
				class="mb-6 alert flex flex-wrap items-center justify-between gap-3"
				role="status"
				data-testid="pwa-update"
			>
				<span>{m.pwa_update_available()}</span>
				<button
					type="button"
					class="btn btn-primary btn-sm"
					data-testid="pwa-update-reload"
					onclick={() => pwa.applyUpdate()}
				>
					{m.pwa_update_reload()}
				</button>
			</div>
		{/if}
		{#if auth.ready && !auth.configured}
			<p class="mb-6 alert alert-warning" role="status" data-testid="config-missing">
				{m.config_missing()}
			</p>
		{/if}
		{#if mfaPending && page.url.pathname !== '/auth/mfa'}
			<div
				class="mb-6 alert flex flex-wrap items-center justify-between gap-3 alert-warning"
				role="status"
				data-testid="mfa-required-banner"
			>
				<span>{m.mfa_banner_text()}</span>
				<a class="btn btn-primary btn-sm" href={resolve('/auth/mfa')}>{m.mfa_banner_cta()}</a>
			</div>
		{/if}
		{@render children()}
	</Shell>
</QueryClientProvider>
