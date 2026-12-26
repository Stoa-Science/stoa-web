<!-- apps/web/src/routes/p/[id]/MyGifts.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { formatUsdNumber } from '#lib/format.ts';
	import { listOwnGifts, setGiftShowName } from '#lib/projects.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
	}

	let { projectId }: Props = $props();
	let error = $state('');

	const giftsQuery = createQuery(() => ({
		queryKey: ['projects', projectId, 'own-gifts'],
		enabled: projectId.length > 0,
		queryFn: () => listOwnGifts(projectId)
	}));

	async function toggle(id: string, showName: boolean) {
		error = '';
		try {
			await setGiftShowName(id, showName);
			await giftsQuery.refetch();
		} catch (caught) {
			console.error(caught);
			error = m.donate_error();
		}
	}
</script>

{#if (giftsQuery.data ?? []).length > 0}
	<section class="mt-8" data-testid="my-gifts">
		<h2 class="font-display text-2xl">{m.my_gifts_heading()}</h2>
		<ul class="mt-4 grid max-w-md gap-3">
			{#each giftsQuery.data ?? [] as gift (gift.id)}
				<li class="flex items-start justify-between gap-3">
					<span>{formatUsdNumber(gift.amount_usd)}</span>
					<label class="flex items-start gap-2">
						<input
							class="checkbox mt-1"
							type="checkbox"
							checked={gift.show_name}
							onchange={(event) => {
								const input = event.currentTarget;
								if (!(input instanceof HTMLInputElement)) return;
								void toggle(gift.id, input.checked);
							}}
							data-testid="my-gift-show-name"
						/>
						<span>{m.donate_show_name()}</span>
					</label>
				</li>
			{/each}
		</ul>
		{#if error}<p class="mt-3 text-error" role="alert">{error}</p>{/if}
	</section>
{/if}
