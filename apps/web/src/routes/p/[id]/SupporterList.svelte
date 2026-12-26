<!-- apps/web/src/routes/p/[id]/SupporterList.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { formatMediumDate, formatUsdNumber } from '#lib/format.ts';
	import { listPublicDonors } from '#lib/projects.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
	}

	let { projectId }: Props = $props();

	const donorsQuery = createQuery(() => ({
		queryKey: ['projects', projectId, 'public-donors'],
		enabled: projectId.length > 0,
		queryFn: () => listPublicDonors(projectId)
	}));
</script>

<section class="mt-8" data-testid="supporter-list">
	<h2 class="font-display text-2xl">{m.supporters_heading()}</h2>
	<p class="mt-2 max-w-2xl">{m.supporters_anonymous_note()}</p>
	{#if donorsQuery.isPending}
		<p class="mt-2" role="status">{m.loading()}</p>
	{:else if (donorsQuery.data ?? []).length === 0}
		<p class="mt-2" data-testid="supporter-empty">{m.supporters_empty()}</p>
	{:else}
		<ul class="mt-4 grid gap-2">
			{#each donorsQuery.data ?? [] as donor, index (donor.gifted_at + donor.donor_name + String(index))}
				<li class="flex flex-wrap justify-between gap-3" data-testid="supporter-item">
					<span class="font-semibold">{donor.donor_name}</span>
					<span>{formatUsdNumber(donor.amount_usd)}</span>
					<span>{formatMediumDate(donor.gifted_at)}</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>
