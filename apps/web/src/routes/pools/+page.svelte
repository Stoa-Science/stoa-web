<!-- apps/web/src/routes/pools/+page.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { readFiatStatus } from '#lib/fiat.ts';
	import { formatUsdNumber } from '#lib/format.ts';
	import {
		listFieldPoolSummaries,
		listOpenPoolCycles,
		selectInitialFieldSlug
	} from '#lib/pools.ts';
	import { listTaxonomy } from '#lib/projects.ts';
	import { subfieldsOf, taxonomyLabel } from '#lib/taxonomy.ts';
	import * as m from '#lib/paraglide/messages.js';
	import PoolGiftForm from './PoolGiftForm.svelte';
	import PoolSupporters from './PoolSupporters.svelte';
	import PoolVotingPanel from './PoolVotingPanel.svelte';

	const summariesQuery = createQuery(() => ({
		queryKey: ['pools', 'summaries-live'],
		enabled: auth.configured,
		staleTime: 0,
		gcTime: 0,
		queryFn: () => listFieldPoolSummaries()
	}));

	const cyclesQuery = createQuery(() => ({
		queryKey: ['pools', 'cycles-live'],
		enabled: auth.configured,
		staleTime: 0,
		gcTime: 0,
		queryFn: () => listOpenPoolCycles()
	}));

	const taxonomyQuery = createQuery(() => ({
		queryKey: ['taxonomy'],
		enabled: auth.configured,
		staleTime: Infinity,
		queryFn: () => listTaxonomy(m.taxonomy_error())
	}));

	const fiatQuery = createQuery(() => ({
		queryKey: ['fiat-status'],
		queryFn: () => readFiatStatus(),
		staleTime: 30_000
	}));

	let selectedFieldSlug = $state('');

	$effect(() => {
		const summaries = summariesQuery.data ?? [];
		if (summaries.length === 0) return;
		const requested = page.url.searchParams.get('field');
		if (
			selectedFieldSlug === '' ||
			!summaries.some((item) => item.field_slug === selectedFieldSlug)
		) {
			selectedFieldSlug = selectInitialFieldSlug(summaries, requested);
		}
	});

	const selectedPool = $derived(
		(summariesQuery.data ?? []).find((item) => item.field_slug === selectedFieldSlug) ?? null
	);
	const selectedSubfields = $derived(
		selectedPool ? subfieldsOf(taxonomyQuery.data ?? [], selectedPool.field_id) : []
	);
	const activeCycle = $derived((cyclesQuery.data ?? [])[0] ?? null);
	const giftNotice = $derived.by(() => {
		const state = page.url.searchParams.get('gift');
		if (state === 'thanks') return 'thanks';
		if (state === 'cancelled') return 'cancelled';
		return null;
	});
</script>

<section data-testid="pools-page">
	<h1 class="font-display text-4xl">{m.pools_title()}</h1>
	<p class="mt-3 max-w-3xl text-base opacity-85">{m.pools_lead()}</p>

	{#if giftNotice === 'thanks'}
		<p class="mt-4 alert text-sm alert-success" role="status" data-testid="pool-gift-return-thanks">
			{m.pool_gift_thanks()}
		</p>
	{:else if giftNotice === 'cancelled'}
		<p class="mt-4 alert text-sm alert-info" role="status" data-testid="pool-gift-return-cancelled">
			{m.pool_gift_cancelled()}
		</p>
	{/if}

	{#if !auth.configured}
		<p class="mt-6" data-testid="pools-empty">{m.pools_empty()}</p>
	{:else if summariesQuery.isPending}
		<p class="mt-6" role="status">{m.loading()}</p>
	{:else if summariesQuery.isError}
		<p class="mt-6 text-error" role="alert" data-testid="pools-error">{m.pools_error()}</p>
	{:else if (summariesQuery.data ?? []).length === 0}
		<p class="mt-6" data-testid="pools-empty">{m.pools_empty()}</p>
	{:else}
		<div class="mt-6 max-w-md">
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.pools_select_label()}</span>
				<select
					class="select-bordered select"
					bind:value={selectedFieldSlug}
					data-testid="pool-field-select"
				>
					{#each summariesQuery.data ?? [] as pool (pool.field_id)}
						<option value={pool.field_slug}>
							{taxonomyLabel(pool.field_slug)} ({formatUsdNumber(pool.total_pool_usd)})
						</option>
					{/each}
				</select>
			</label>
		</div>

		{#if selectedPool}
			<div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="pool-summary-cards">
				<div class="rounded-box border border-base-300 bg-base-100 p-4">
					<p class="text-xs font-semibold tracking-wide text-secondary uppercase">
						{m.pools_total_label()}
					</p>
					<p class="font-display mt-1 text-3xl" data-testid="pool-total-usd">
						{formatUsdNumber(selectedPool.total_pool_usd)}
					</p>
				</div>
				<div class="rounded-box border border-base-300 bg-base-100 p-4">
					<p class="text-xs font-semibold tracking-wide text-secondary uppercase">
						{m.pools_splits_label()}
					</p>
					<p class="font-display mt-1 text-2xl" data-testid="pool-splits-usd">
						{formatUsdNumber(selectedPool.from_project_splits_usd)}
					</p>
				</div>
				<div class="rounded-box border border-base-300 bg-base-100 p-4">
					<p class="text-xs font-semibold tracking-wide text-secondary uppercase">
						{m.pools_direct_label()}
					</p>
					<p class="font-display mt-1 text-2xl" data-testid="pool-direct-usd">
						{formatUsdNumber(selectedPool.from_direct_gifts_usd)}
					</p>
				</div>
				<div class="rounded-box border border-base-300 bg-base-100 p-4">
					<p class="text-xs font-semibold tracking-wide text-secondary uppercase">
						{m.pools_active_studies_label()}
					</p>
					<p class="font-display mt-1 text-2xl" data-testid="pool-study-counts">
						{selectedPool.active_project_count}
						{#if selectedPool.open_foundation_count > 0}
							<span class="text-sm font-normal opacity-75">
								({selectedPool.open_foundation_count}
								{m.pools_open_foundations_label()})
							</span>
						{/if}
					</p>
				</div>
			</div>

			<div class="mt-8 grid gap-8 lg:grid-cols-2">
				<PoolGiftForm
					fieldId={selectedPool.field_id}
					subfields={selectedSubfields}
					signedIn={auth.session != null}
					onrampReady={fiatQuery.data?.onramp === 'ready'}
					paymasterReady={fiatQuery.data?.paymaster === 'ready'}
				/>
				<PoolSupporters
					fieldId={selectedPool.field_id}
					signedIn={auth.session != null}
					userId={auth.session?.user.id ?? ''}
				/>
			</div>

			<div class="mt-8">
				<PoolVotingPanel
					cycle={activeCycle}
					fieldId={selectedPool.field_id}
					signedIn={auth.session != null}
					userId={auth.session?.user.id ?? ''}
				/>
			</div>
		{/if}
	{/if}
</section>
