<!-- apps/web/src/routes/dashboard/PayoutAccountCard.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { page } from '$app/state';
	import { isSafeHttpUrl } from '@stoa/types';
	import { readPayoutAccountStatus, startPayoutOnboarding } from '#lib/fiat.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		userId: string;
		hasOrcid: boolean;
	}

	let { userId, hasOrcid }: Props = $props();

	let busy = $state(false);
	let error = $state('');
	let notice = $state('');

	const payoutParam = $derived(page.url.searchParams.get('payouts'));
	const returnNotice = $derived(
		payoutParam === 'return'
			? m.dashboard_payouts_return_notice()
			: payoutParam === 'refresh'
				? m.dashboard_payouts_refresh_notice()
				: ''
	);

	const statusQuery = createQuery(() => ({
		queryKey: ['payout-account', userId],
		enabled: hasOrcid && userId.length > 0,
		staleTime: payoutParam === 'return' ? 0 : 60_000,
		queryFn: () => readPayoutAccountStatus()
	}));

	const current = $derived(statusQuery.data ?? null);
	const visible = $derived(
		current != null &&
			(current.status === 'not_connected' ||
				current.status === 'pending' ||
				current.status === 'ready')
	);

	async function openSetup() {
		busy = true;
		error = '';
		notice = '';
		try {
			const result = await startPayoutOnboarding();
			if (result.status === 'ready' && isSafeHttpUrl(result.redirectUrl)) {
				await queryClient.invalidateQueries({ queryKey: ['payout-account', userId] });
				window.location.assign(result.redirectUrl);
				return;
			}
			if (result.status === 'not_set_up' || result.status === 'test_mode_only') {
				notice = m.dashboard_payouts_not_setup();
				return;
			}
			error = m.dashboard_payouts_error();
		} catch (caught) {
			console.error(caught);
			error = m.dashboard_payouts_error();
		} finally {
			busy = false;
		}
	}
</script>

{#if visible && current}
	<section
		class="mt-8 rounded-box border border-base-300 bg-base-100 p-5"
		data-testid="dashboard-payouts"
	>
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<h2 class="font-display text-2xl">{m.dashboard_payouts_heading()}</h2>
				<p class="mt-1 text-sm opacity-80">{m.dashboard_payouts_lead()}</p>
			</div>
			{#if current.status === 'ready'}
				<span class="badge badge-success" data-testid="payouts-status-badge">
					{m.dashboard_payouts_ready()}
				</span>
			{/if}
		</div>

		{#if returnNotice}
			<p class="mt-3 text-sm text-info" role="status" data-testid="payouts-return-notice">
				{returnNotice}
			</p>
		{/if}

		{#if current.status === 'not_connected'}
			<p class="mt-3 text-sm" data-testid="payouts-state-text">
				{m.dashboard_payouts_not_connected()}
			</p>
		{:else if current.status === 'pending'}
			<p class="mt-3 text-sm" data-testid="payouts-state-text">
				{current.detailsSubmitted
					? m.dashboard_payouts_pending_review()
					: m.dashboard_payouts_pending()}
			</p>
		{:else if current.status === 'ready'}
			<p class="mt-3 text-sm" data-testid="payouts-state-text">
				{m.dashboard_payouts_ready_note()}
			</p>
		{/if}

		<div class="mt-4">
			<button
				class={current.status === 'ready' ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm'}
				type="button"
				disabled={busy}
				data-testid="payouts-cta"
				onclick={() => void openSetup()}
			>
				{#if current.status === 'ready'}
					{m.dashboard_payouts_manage_cta()}
				{:else if current.status === 'pending'}
					{m.dashboard_payouts_continue_cta()}
				{:else}
					{m.dashboard_payouts_setup_cta()}
				{/if}
			</button>
		</div>

		{#if notice}
			<p class="mt-3 text-sm" role="status" data-testid="payouts-notice">{notice}</p>
		{/if}
		{#if error}
			<p class="mt-3 text-sm text-error" role="alert" data-testid="payouts-error">{error}</p>
		{/if}
	</section>
{/if}
