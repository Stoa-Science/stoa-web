<!-- apps/web/src/routes/workspace/[id]/WorkspaceCoAuthors.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import type { ContributorRole, ProjectContributor, ResearcherCandidate } from '@stoa/types';
	import {
		CONTRIBUTION_NOTE_MAX_LENGTH,
		inviteContributor,
		listProjectContributors,
		removeContributor,
		RESEARCHER_SEARCH_MIN_LENGTH,
		searchResearchers,
		updateContributorCredit
	} from '#lib/collaboration.ts';
	import { contributorRoleLabel, contributorStatusLabel } from '#lib/labels.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		ownerId: string;
		projectHalted: boolean;
	}

	let { projectId, ownerId, projectHalted }: Props = $props();

	let searchTerm = $state('');
	let searchBusy = $state(false);
	let searchDone = $state(false);
	let candidates = $state<ResearcherCandidate[]>([]);
	let selectedCandidate = $state<ResearcherCandidate | null>(null);
	let inviteRole = $state<ContributorRole>('co_author');
	let inviteOrder = $state(1);
	let inviteNote = $state('');
	let busy = $state(false);
	let notice = $state('');
	let error = $state('');

	let editingId = $state<string | null>(null);
	let editRole = $state<ContributorRole>('co_author');
	let editOrder = $state(1);
	let editNote = $state('');

	const contributorsQuery = createQuery(() => ({
		queryKey: ['projects', projectId, 'contributors'],
		enabled: projectId.length > 0,
		queryFn: () => listProjectContributors(projectId)
	}));

	const existingUserIds = $derived(
		new Set([ownerId, ...(contributorsQuery.data ?? []).map((item) => item.user_id)])
	);
	const availableCandidates = $derived(
		candidates.filter((candidate) => !existingUserIds.has(candidate.id))
	);

	async function runSearch(event: SubmitEvent) {
		event.preventDefault();
		notice = '';
		error = '';
		selectedCandidate = null;
		const cleaned = searchTerm.trim();
		if (cleaned.length < RESEARCHER_SEARCH_MIN_LENGTH) {
			candidates = [];
			searchDone = false;
			return;
		}
		searchBusy = true;
		try {
			candidates = await searchResearchers(cleaned);
			searchDone = true;
		} finally {
			searchBusy = false;
		}
	}

	function selectCandidate(candidate: ResearcherCandidate) {
		selectedCandidate = candidate;
		inviteRole = 'co_author';
		inviteOrder = (contributorsQuery.data?.length ?? 0) + 1;
		inviteNote = '';
		notice = '';
		error = '';
	}

	async function sendInvite(event: SubmitEvent) {
		event.preventDefault();
		if (!selectedCandidate) return;
		busy = true;
		notice = '';
		error = '';
		try {
			const status = await inviteContributor({
				projectId,
				userId: selectedCandidate.id,
				role: inviteRole,
				creditOrder: inviteOrder,
				contributionNote: inviteNote
			});
			if (status === 'invited') {
				selectedCandidate = null;
				inviteNote = '';
				notice = m.workspace_coauthors_invited();
				await queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'contributors'] });
				return;
			}
			error =
				status === 'duplicate' ? m.workspace_coauthors_duplicate() : m.workspace_coauthors_error();
		} finally {
			busy = false;
		}
	}

	function startEdit(item: ProjectContributor) {
		editingId = item.id;
		editRole = item.role;
		editOrder = item.credit_order;
		editNote = item.contribution_note;
		notice = '';
		error = '';
	}

	async function saveEdit(contributorId: string) {
		busy = true;
		notice = '';
		error = '';
		try {
			const status = await updateContributorCredit(contributorId, {
				role: editRole,
				creditOrder: editOrder,
				contributionNote: editNote
			});
			if (status === 'updated') {
				editingId = null;
				notice = m.workspace_coauthors_saved();
				await queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'contributors'] });
				return;
			}
			error = m.workspace_coauthors_error();
		} finally {
			busy = false;
		}
	}

	async function removeItem(contributorId: string) {
		busy = true;
		notice = '';
		error = '';
		try {
			const status = await removeContributor(contributorId);
			if (status === 'removed') {
				if (editingId === contributorId) editingId = null;
				notice = m.workspace_coauthors_removed();
				await queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'contributors'] });
				return;
			}
			error = m.workspace_coauthors_error();
		} finally {
			busy = false;
		}
	}
</script>

<section
	class="mt-10 rounded-box border border-base-300 bg-base-100 p-6"
	data-testid="workspace-coauthors"
>
	<h2 class="font-display text-2xl">{m.workspace_coauthors_heading()}</h2>
	<p class="mt-2 max-w-2xl text-sm opacity-80">{m.workspace_coauthors_help()}</p>

	{#if !projectHalted}
		<form class="mt-4 flex flex-wrap items-end gap-3" onsubmit={(event) => void runSearch(event)}>
			<label class="flex min-w-60 flex-1 flex-col gap-1">
				<span class="font-semibold">{m.workspace_coauthors_search_label()}</span>
				<input
					class="input-bordered input"
					type="search"
					minlength={RESEARCHER_SEARCH_MIN_LENGTH}
					placeholder={m.workspace_coauthors_search_placeholder()}
					bind:value={searchTerm}
					data-testid="coauthor-search-input"
				/>
			</label>
			<button
				class="btn btn-outline"
				type="submit"
				disabled={searchBusy || searchTerm.trim().length < RESEARCHER_SEARCH_MIN_LENGTH}
				data-testid="coauthor-search-submit"
			>
				{searchBusy ? m.loading() : m.workspace_coauthors_search_label()}
			</button>
		</form>

		{#if searchDone && availableCandidates.length === 0 && !selectedCandidate}
			<p class="mt-3 text-sm opacity-75" data-testid="coauthor-search-empty">
				{m.workspace_coauthors_search_empty()}
			</p>
		{:else if availableCandidates.length > 0 && !selectedCandidate}
			<ul class="mt-3 divide-y rounded-box border border-base-300" data-testid="coauthor-results">
				{#each availableCandidates as candidate (candidate.id)}
					<li class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
						<div>
							<span class="font-semibold">{candidate.full_name}</span>
							{#if candidate.affiliation}
								<span class="ml-1 opacity-75">({candidate.affiliation})</span>
							{/if}
							{#if candidate.orcid_id}
								<span class="ml-2 badge badge-ghost badge-xs">ORCID {candidate.orcid_id}</span>
							{/if}
						</div>
						<button
							class="btn btn-outline btn-xs"
							type="button"
							data-testid="coauthor-pick"
							onclick={() => selectCandidate(candidate)}
						>
							{m.workspace_coauthors_invite()}
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if selectedCandidate}
			<form
				class="mt-4 grid gap-3 rounded-box bg-base-200 p-4"
				onsubmit={(event) => void sendInvite(event)}
				data-testid="coauthor-invite-form"
			>
				<p class="text-sm font-semibold">
					{selectedCandidate.full_name}
					{#if selectedCandidate.affiliation}
						<span class="font-normal opacity-75">({selectedCandidate.affiliation})</span>
					{/if}
				</p>
				<div class="grid gap-3 sm:grid-cols-2">
					<label class="flex flex-col gap-1">
						<span class="text-sm font-semibold">{m.workspace_coauthors_role_label()}</span>
						<select
							class="select-bordered select select-sm"
							bind:value={inviteRole}
							data-testid="coauthor-invite-role"
						>
							<option value="co_author">{m.contributor_role_co_author()}</option>
							<option value="contributor">{m.contributor_role_contributor()}</option>
						</select>
					</label>
					<label class="flex flex-col gap-1">
						<span class="text-sm font-semibold">{m.workspace_coauthors_order_label()}</span>
						<input
							class="input-bordered input input-sm"
							type="number"
							min="1"
							max="500"
							bind:value={inviteOrder}
							data-testid="coauthor-invite-order"
						/>
					</label>
				</div>
				<label class="flex flex-col gap-1">
					<span class="text-sm font-semibold">{m.workspace_coauthors_note_label()}</span>
					<input
						class="input-bordered input input-sm"
						type="text"
						maxlength={CONTRIBUTION_NOTE_MAX_LENGTH}
						placeholder={m.workspace_coauthors_note_placeholder()}
						bind:value={inviteNote}
						data-testid="coauthor-invite-note"
					/>
				</label>
				<div class="flex flex-wrap gap-2">
					<button
						class="btn btn-primary btn-sm"
						type="submit"
						disabled={busy}
						data-testid="coauthor-invite-submit"
					>
						{m.workspace_coauthors_invite()}
					</button>
					<button
						class="btn btn-ghost btn-sm"
						type="button"
						onclick={() => (selectedCandidate = null)}
					>
						{m.fork_cancel()}
					</button>
				</div>
			</form>
		{/if}
	{/if}

	{#if notice}
		<p class="mt-3 text-sm text-success" role="status" data-testid="coauthor-notice">{notice}</p>
	{/if}
	{#if error}
		<p class="mt-3 text-sm text-error" role="alert" data-testid="coauthor-error">{error}</p>
	{/if}

	{#if contributorsQuery.isPending}
		<p class="mt-4 text-sm" role="status">{m.loading()}</p>
	{:else if (contributorsQuery.data ?? []).length === 0}
		<p class="mt-4 text-sm opacity-75" data-testid="coauthor-list-empty">
			{m.workspace_coauthors_empty()}
		</p>
	{:else}
		<ul class="mt-4 divide-y rounded-box border border-base-300" data-testid="coauthor-list">
			{#each contributorsQuery.data ?? [] as item (item.id)}
				<li class="p-4 text-sm" data-testid="coauthor-row">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-semibold">{item.user?.full_name ?? ''}</span>
							<span class="badge badge-outline badge-sm">{contributorRoleLabel(item.role)}</span>
							<span class="badge badge-ghost badge-sm">{contributorStatusLabel(item.status)}</span>
							<span class="text-xs opacity-70">#{item.credit_order}</span>
						</div>
						<div class="flex flex-wrap gap-2">
							{#if editingId !== item.id}
								<button
									class="btn btn-ghost btn-xs"
									type="button"
									disabled={busy}
									onclick={() => startEdit(item)}
								>
									{m.workspace_coauthors_save()}
								</button>
							{/if}
							<button
								class="btn btn-ghost text-error btn-xs"
								type="button"
								disabled={busy}
								data-testid="coauthor-remove"
								onclick={() => void removeItem(item.id)}
							>
								{m.workspace_coauthors_remove()}
							</button>
						</div>
					</div>
					{#if item.contribution_note && editingId !== item.id}
						<p class="mt-1 text-xs opacity-75">{item.contribution_note}</p>
					{/if}
					{#if editingId === item.id}
						<div class="mt-3 grid gap-2 rounded-box bg-base-200 p-3">
							<div class="grid gap-2 sm:grid-cols-2">
								<select class="select-bordered select select-sm" bind:value={editRole}>
									<option value="co_author">{m.contributor_role_co_author()}</option>
									<option value="contributor">{m.contributor_role_contributor()}</option>
								</select>
								<input
									class="input-bordered input input-sm"
									type="number"
									min="1"
									max="500"
									bind:value={editOrder}
								/>
							</div>
							<input
								class="input-bordered input input-sm"
								type="text"
								maxlength={CONTRIBUTION_NOTE_MAX_LENGTH}
								bind:value={editNote}
							/>
							<div class="flex gap-2">
								<button
									class="btn btn-primary btn-xs"
									type="button"
									disabled={busy}
									onclick={() => void saveEdit(item.id)}
								>
									{m.workspace_coauthors_save()}
								</button>
								<button
									class="btn btn-ghost btn-xs"
									type="button"
									onclick={() => (editingId = null)}
								>
									{m.fork_cancel()}
								</button>
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>
