<!-- apps/web/src/lib/porch/RevisionTimeline.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { auth } from '#lib/auth.svelte.ts';
	import { formatMediumDate } from '#lib/format.ts';
	import { listRevisions } from '#lib/projects.ts';
	import { labelRevisions } from '#lib/revisions.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		oncompare?: (fromHash: string, toHash: string) => void;
	}

	let { projectId, oncompare }: Props = $props();

	const query = createQuery(() => ({
		queryKey: ['revisions', projectId],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listRevisions(projectId, m.project_revisions_error())
	}));

	const chronological = $derived(labelRevisions(query.data ?? []));
	const revisions = $derived(
		[...chronological]
			.map((revision, index) => ({
				revision,
				previousHash: index > 0 ? chronological[index - 1].commit_hash : null
			}))
			.reverse()
	);
</script>

<section data-testid="revision-timeline">
	<h2 class="font-display text-2xl">{m.project_revisions_heading()}</h2>
	{#if query.isPending}
		<p class="mt-2" role="status">{m.loading()}</p>
	{:else if query.isError}
		<p class="mt-2 text-error" role="alert">{m.project_revisions_error()}</p>
	{:else if revisions.length === 0}
		<p class="mt-2" data-testid="revisions-empty">{m.project_revisions_empty()}</p>
	{:else}
		<ol class="mt-3 space-y-3">
			{#each revisions as { revision, previousHash } (revision.id)}
				<li
					class="rounded-box border border-base-300 p-3"
					data-testid="revision-item"
					data-revision-id={revision.id}
				>
					<div class="flex flex-wrap items-baseline justify-between gap-2">
						<p class="font-semibold">{revision.label}</p>
						<div class="flex flex-wrap items-center gap-2">
							{#if revision.is_milestone}
								<span class="badge badge-outline">{m.project_revision_milestone()}</span>
							{/if}
							{#if oncompare && previousHash}
								<button
									class="btn btn-ghost btn-xs"
									type="button"
									data-testid="revision-compare-btn"
									onclick={() => oncompare(previousHash, revision.commit_hash)}
								>
									{m.diff_compare_action()}
								</button>
							{/if}
						</div>
					</div>
					<p class="text-sm opacity-70">{formatMediumDate(revision.created_at)}</p>
				</li>
			{/each}
		</ol>
	{/if}
</section>
