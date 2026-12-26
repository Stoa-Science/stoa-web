<!-- apps/web/src/lib/porch/HeartbeatPanel.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { resolve } from '$app/paths';
	import { auth } from '#lib/auth.svelte.ts';
	import { heartbeatSourceLabel, heartbeatStateLabel } from '#lib/labels.ts';
	import { getProject, listHeartbeats, sendActivityCheck } from '#lib/projects.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
	}

	let { projectId }: Props = $props();

	let notice = $state('');
	let error = $state('');
	let missingEmail = $state(false);
	let pending = $state(false);

	const projectQuery = createQuery(() => ({
		queryKey: ['projects', projectId],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => getProject(projectId, m.project_missing())
	}));
	const query = createQuery(() => ({
		queryKey: ['heartbeats', projectId],
		enabled: auth.configured && projectId.length > 0 && projectQuery.isSuccess,
		queryFn: () => listHeartbeats(projectId, m.explore_error())
	}));

	const isOwner = $derived(
		auth.session != null && projectQuery.data?.owner_id === auth.session.user.id
	);
	const beats = $derived(query.data ?? []);

	async function send() {
		notice = '';
		error = '';
		missingEmail = false;
		pending = true;
		try {
			const result = await sendActivityCheck(projectId);
			if (result === 'sent') {
				notice = m.heartbeat_sent();
				await queryClient.invalidateQueries({ queryKey: ['heartbeats', projectId] });
			} else if (result === 'email_not_configured') {
				error = m.heartbeat_email_unavailable();
			} else if (result === 'missing_email') {
				missingEmail = true;
				error = m.heartbeat_missing_email();
			} else if (result === 'not_listed') {
				error = m.heartbeat_not_listed();
			} else {
				error = m.heartbeat_error();
			}
		} finally {
			pending = false;
		}
	}
</script>

<section data-testid="heartbeat-panel">
	<h2 class="font-display text-2xl">{m.heartbeat_heading()}</h2>
	{#if query.isPending}
		<p class="mt-2" role="status">{m.loading()}</p>
	{:else if beats.length === 0}
		<p class="mt-2" data-testid="heartbeat-empty">{m.heartbeat_empty()}</p>
	{:else}
		<ul class="mt-3 space-y-3" data-testid="heartbeat-list">
			{#each beats as beat (beat.id)}
				<li class="rounded-box border border-base-300 p-3" data-testid="heartbeat-item">
					<p class="text-sm font-semibold text-secondary">{heartbeatSourceLabel(beat.source)}</p>
					<p class="mt-1">{beat.summary}</p>
					<p class="text-sm opacity-70">{heartbeatStateLabel(beat.state)}</p>
				</li>
			{/each}
		</ul>
	{/if}

	{#if isOwner}
		<button
			class="btn mt-4 btn-outline"
			type="button"
			disabled={pending}
			data-testid="heartbeat-send"
			onclick={() => void send()}
		>
			{m.heartbeat_send()}
		</button>
		{#if notice}<p class="mt-2" role="status" data-testid="heartbeat-notice">{notice}</p>{/if}
		{#if error}<p class="mt-2 text-error" role="alert" data-testid="heartbeat-error">
				{error}
				{#if missingEmail}
					<a class="ml-1 link" href={resolve('/dashboard')} data-testid="heartbeat-add-email-link">
						{m.heartbeat_add_email_link()}
					</a>
				{/if}
			</p>{/if}
	{/if}
</section>
