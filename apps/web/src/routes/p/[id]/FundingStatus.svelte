<!-- apps/web/src/routes/p/[id]/FundingStatus.svelte -->
<script lang="ts">
	import { formatUsdNumber } from '#lib/format.ts';
	import type { Payout, Tranche } from '@stoa/types';
	import { payoutLabel, trancheLabel } from '#lib/labels.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		tranches: Tranche[];
		payouts: Payout[];
		isLead: boolean;
	}

	let { tranches, payouts, isLead }: Props = $props();
</script>

<section class="mt-8" data-testid="tranche-panel">
	<h2 class="font-display text-2xl">{m.tranche_heading()}</h2>
	{#if tranches.length === 0}
		<p class="mt-2" data-testid="tranche-empty">{m.tranche_empty()}</p>
	{:else}
		<ul class="mt-3 divide-y">
			{#each tranches as tranche (tranche.id)}
				<li class="flex items-center justify-between gap-3 py-3" data-testid="tranche-row">
					<span>{trancheLabel(tranche.status)}</span>
					<span>{formatUsdNumber(tranche.amount_usd)}</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

{#if isLead}
	<section class="mt-8" data-testid="payout-panel">
		<h2 class="font-display text-2xl">{m.payout_heading()}</h2>
		{#if payouts.length === 0}
			<p class="mt-2" data-testid="payout-empty">{m.payout_empty()}</p>
		{:else}
			<ul class="mt-3 divide-y">
				{#each payouts as payout (payout.id)}
					<li class="flex items-center justify-between gap-3 py-3" data-testid="payout-row">
						<span>{payoutLabel(payout.status)}</span>
						<span>{formatUsdNumber(payout.amount_usd)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}
