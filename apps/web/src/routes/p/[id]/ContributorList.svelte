<!-- apps/web/src/routes/p/[id]/ContributorList.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { listProjectContributors, normalizeOrcidId } from '#lib/collaboration.ts';
	import { contributorRoleLabel } from '#lib/labels.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
	}

	let { projectId }: Props = $props();

	const contributorsQuery = createQuery(() => ({
		queryKey: ['projects', projectId, 'contributors'],
		enabled: projectId.length > 0,
		queryFn: () => listProjectContributors(projectId)
	}));

	const accepted = $derived(
		(contributorsQuery.data ?? []).filter((item) => item.status === 'accepted')
	);
</script>

{#if accepted.length > 0}
	<section class="mt-4" data-testid="project-contributors">
		<h2 class="text-sm font-semibold tracking-wide text-secondary uppercase">
			{m.contributors_heading()}
		</h2>
		<ul class="mt-2 flex flex-wrap gap-2">
			{#each accepted as item (item.id)}
				{const orcid = $derived(normalizeOrcidId(item.user?.orcid_id))}
				<li
					class="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-100 px-3 py-2 text-sm"
					data-testid="project-contributor-item"
				>
					<span class="font-semibold">{item.user?.full_name ?? ''}</span>
					{#if item.user?.affiliation}
						<span class="opacity-75">({item.user.affiliation})</span>
					{/if}
					<span class="badge badge-outline badge-sm">{contributorRoleLabel(item.role)}</span>
					{#if orcid}
						<a
							class="link text-xs"
							href={`https://orcid.org/${orcid}`}
							target="_blank"
							rel="noopener noreferrer"
							data-testid="contributor-orcid-link"
						>
							ORCID {orcid}
						</a>
					{/if}
					{#if item.contribution_note}
						<span class="w-full text-xs opacity-75">{item.contribution_note}</span>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
