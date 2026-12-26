<!-- apps/web/src/routes/pools/PoolSupporters.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { formatMediumDate, formatUsdNumber } from '#lib/format.ts';
	import {
		listFieldPoolPublicDonors,
		listOwnFieldPoolGifts,
		setFieldPoolGiftShowName
	} from '#lib/pools.ts';
	import { queryClient } from '#lib/query.ts';
	import { taxonomyLabel } from '#lib/taxonomy.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		fieldId: string;
		signedIn: boolean;
		userId: string;
	}

	let { fieldId, signedIn, userId }: Props = $props();

	let togglingId = $state<string | null>(null);

	const donorsQuery = createQuery(() => ({
		queryKey: ['pools', fieldId, 'public-donors-live'],
		enabled: fieldId.length > 0,
		staleTime: 0,
		gcTime: 0,
		queryFn: () => listFieldPoolPublicDonors(fieldId)
	}));

	const ownGiftsQuery = createQuery(() => ({
		queryKey: ['pools', fieldId, 'own-gifts-live', userId],
		enabled: signedIn && fieldId.length > 0 && userId.length > 0,
		staleTime: 0,
		gcTime: 0,
		queryFn: () => listOwnFieldPoolGifts(fieldId)
	}));

	async function toggleShowName(giftId: string, showName: boolean) {
		togglingId = giftId;
		try {
			const ok = await setFieldPoolGiftShowName(giftId, showName);
			if (ok) {
				await Promise.all([
					queryClient.invalidateQueries({ queryKey: ['pools', fieldId, 'public-donors-live'] }),
					queryClient.invalidateQueries({
						queryKey: ['pools', fieldId, 'own-gifts-live', userId]
					})
				]);
			}
		} finally {
			togglingId = null;
		}
	}
</script>

<section class="rounded-box border border-base-300 bg-base-100 p-6" data-testid="pool-supporters">
	<h2 class="font-display text-2xl">{m.pool_supporters_heading()}</h2>
	<p class="mt-2 text-sm opacity-80">{m.pool_supporters_anonymous_note()}</p>

	{#if donorsQuery.isPending}
		<p class="mt-3 text-sm" role="status">{m.loading()}</p>
	{:else if (donorsQuery.data ?? []).length === 0}
		<p class="mt-3 text-sm opacity-75" data-testid="pool-supporters-empty">
			{m.pool_supporters_empty()}
		</p>
	{:else}
		<ul class="mt-4 divide-y" data-testid="pool-supporters-list">
			{#each donorsQuery.data ?? [] as donor, index (donor.gifted_at + donor.donor_name + String(index))}
				<li
					class="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
					data-testid="pool-supporter-item"
				>
					<div>
						<span class="font-semibold">{donor.donor_name}</span>
						{#if donor.subfield_slug}
							<span class="ml-2 badge badge-ghost badge-xs">
								{taxonomyLabel(donor.subfield_slug)}
							</span>
						{/if}
					</div>
					<div class="flex items-center gap-3">
						<span>{formatUsdNumber(donor.amount_usd)}</span>
						<span class="opacity-75">{formatMediumDate(donor.gifted_at)}</span>
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	{#if signedIn && (ownGiftsQuery.data ?? []).length > 0}
		<div class="mt-6 border-t border-base-300 pt-4" data-testid="pool-own-gifts">
			<h3 class="font-display text-lg">{m.pool_my_gifts_heading()}</h3>
			<ul class="mt-2 divide-y">
				{#each ownGiftsQuery.data ?? [] as gift (gift.id)}
					<li class="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
						<div>
							<span class="font-semibold">{formatUsdNumber(gift.amount_usd)}</span>
							<span class="ml-2 opacity-75">{formatMediumDate(gift.created_at)}</span>
						</div>
						<label class="flex items-center gap-2">
							<input
								class="checkbox checkbox-sm"
								type="checkbox"
								checked={gift.show_name}
								disabled={togglingId === gift.id}
								onchange={(event) => {
									const target = event.currentTarget;
									if (target instanceof HTMLInputElement) {
										void toggleShowName(gift.id, target.checked);
									}
								}}
							/>
							<span class="text-xs">{m.pool_gift_show_name()}</span>
						</label>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>
