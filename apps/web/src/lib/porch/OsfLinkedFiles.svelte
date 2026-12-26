<!-- apps/web/src/lib/porch/OsfLinkedFiles.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { formatDatasetSize } from '@stoa/ui';
	import { auth } from '#lib/auth.svelte.ts';
	import { formatMediumDate } from '#lib/format.ts';
	import { safeOsfNodeId } from '#lib/osf.ts';
	import { listOsfFiles } from '#lib/projects.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		osfNodeId: string | null;
	}

	let { projectId, osfNodeId }: Props = $props();

	const linkedNodeId = $derived(safeOsfNodeId(osfNodeId));

	const filesQuery = createQuery(() => ({
		queryKey: ['osf-files', projectId],
		enabled: auth.configured && projectId.length > 0 && Boolean(osfNodeId),
		queryFn: () => listOsfFiles(projectId, m.osf_error())
	}));

	const files = $derived(filesQuery.data ?? []);
</script>

{#if osfNodeId || files.length > 0}
	<section class="mt-8" data-testid="osf-linked-section">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="font-display text-2xl">{m.osf_linked_heading()}</h2>
			{#if linkedNodeId}
				<a
					class="link font-mono text-sm"
					href={`https://osf.io/${encodeURIComponent(linkedNodeId)}/`}
					target="_blank"
					rel="noopener noreferrer"
					data-testid="osf-public-node-link"
				>
					https://osf.io/{linkedNodeId}/
				</a>
			{/if}
		</div>

		{#if files.length > 0}
			<p class="mt-2 text-sm opacity-75" data-testid="osf-file-count">
				{m.osf_linked()}
				{files.length}
			</p>
			<ul
				class="mt-3 divide-y rounded-box border border-base-300 bg-base-100"
				data-testid="osf-public-file-list"
			>
				{#each files as file (file.id)}
					<li class="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
						<span class="font-mono text-xs">{file.path || file.name}</span>
						<div class="flex flex-wrap items-center gap-3 text-xs opacity-70">
							{#if file.size_bytes != null}
								<span>{formatDatasetSize(file.size_bytes)}</span>
							{/if}
							{#if file.modified_at}
								<span>{formatMediumDate(file.modified_at)}</span>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{:else if osfNodeId}
			<p class="mt-2 text-sm opacity-75">{m.osf_linked_no_files()}</p>
		{/if}
	</section>
{/if}
