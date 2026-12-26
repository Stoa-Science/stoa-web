<!-- apps/web/src/routes/workspace/[id]/+page.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { getProject } from '#lib/projects.ts';
	import * as m from '#lib/paraglide/messages.js';
	import WorkspaceForm from './WorkspaceForm.svelte';

	const id = $derived(page.params.id ?? '');

	const query = createQuery(() => ({
		queryKey: ['projects', id],
		enabled: auth.configured && id.length > 0,
		queryFn: () => getProject(id, m.project_missing())
	}));

	const isOwner = $derived(auth.session != null && query.data?.owner_id === auth.session.user.id);
</script>

<section data-testid="workspace-page">
	<h1 class="font-display text-4xl">{m.workspace_title()}</h1>
	{#if query.isPending}
		<p class="mt-4" role="status">{m.loading()}</p>
	{:else if !query.data}
		<p class="mt-4 text-error" role="alert">{m.project_missing()}</p>
	{:else if auth.ready && !isOwner}
		<p class="mt-4" data-testid="workspace-forbidden">{m.workspace_forbidden()}</p>
	{:else}
		<WorkspaceForm project={query.data} />
	{/if}
</section>
