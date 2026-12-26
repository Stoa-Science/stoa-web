<!-- apps/web/src/routes/pools/PoolVotingPanel.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { resolve } from '$app/paths';
	import { StatusBadge } from '@stoa/ui';
	import type { FieldPoolCycle } from '@stoa/types';
	import { formatMediumDate } from '#lib/format.ts';
	import { statusLabel } from '#lib/labels.ts';
	import {
		castFieldPoolVote,
		getMyFieldPoolVote,
		listFieldPoolStandings,
		POOL_RATIONALE_MAX_LENGTH,
		withdrawFieldPoolVote
	} from '#lib/pools.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		cycle: FieldPoolCycle | null;
		fieldId: string;
		signedIn: boolean;
		userId: string;
	}

	let { cycle, fieldId, signedIn, userId }: Props = $props();

	let selectedProjectId = $state('');
	let rationale = $state('');
	let busy = $state(false);
	let notice = $state('');
	let error = $state('');

	const cycleId = $derived(cycle?.id ?? '');

	const standingsQuery = createQuery(() => ({
		queryKey: ['pools', 'standings-live', cycleId, fieldId],
		enabled: cycleId.length > 0 && fieldId.length > 0,
		staleTime: 0,
		gcTime: 0,
		queryFn: () => listFieldPoolStandings(cycleId, fieldId)
	}));

	const myVoteQuery = createQuery(() => ({
		queryKey: ['pools', 'my-vote-live', cycleId, fieldId, userId],
		enabled: signedIn && cycleId.length > 0 && fieldId.length > 0 && userId.length > 0,
		staleTime: 0,
		gcTime: 0,
		queryFn: () => getMyFieldPoolVote(cycleId, fieldId)
	}));

	$effect(() => {
		const existing = myVoteQuery.data;
		if (existing) {
			selectedProjectId = existing.project_id;
			rationale = existing.rationale;
		} else if (!busy) {
			const stillListed = (standingsQuery.data ?? []).some(
				(item) => item.project_id === selectedProjectId
			);
			if (!stillListed) {
				selectedProjectId = '';
				rationale = '';
			}
		}
	});

	async function invalidateVoteQueries() {
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: ['pools', 'standings-live', cycleId, fieldId] }),
			queryClient.invalidateQueries({
				queryKey: ['pools', 'my-vote-live', cycleId, fieldId, userId]
			})
		]);
	}

	async function submitVote(event: SubmitEvent) {
		event.preventDefault();
		if (!cycle || !signedIn || !selectedProjectId) return;
		busy = true;
		notice = '';
		error = '';
		try {
			const result = await castFieldPoolVote({
				cycleId: cycle.id,
				fieldId,
				projectId: selectedProjectId,
				rationale,
				existingVoteId: myVoteQuery.data?.id ?? null
			});
			if (result.status === 'saved') {
				notice = m.pool_voting_saved();
				await invalidateVoteQueries();
				return;
			}
			switch (result.status) {
				case 'self_vote':
					error = m.pool_voting_error_self();
					break;
				case 'coauthor_vote':
					error = m.pool_voting_error_coauthor();
					break;
				case 'cycle_closed':
					error = m.pool_voting_error_closed();
					break;
				case 'not_eligible':
					error = m.pool_voting_error_ineligible();
					break;
				case 'sign_in':
					error = m.pool_voting_sign_in();
					break;
				default:
					error = m.pool_voting_error_generic();
			}
		} finally {
			busy = false;
		}
	}

	async function withdraw() {
		const existing = myVoteQuery.data;
		if (!existing) return;
		busy = true;
		notice = '';
		error = '';
		try {
			const result = await withdrawFieldPoolVote(existing.id);
			if (result === 'withdrawn') {
				selectedProjectId = '';
				rationale = '';
				notice = m.pool_voting_withdrawn();
				await invalidateVoteQueries();
				return;
			}
			error =
				result === 'cycle_closed' ? m.pool_voting_error_closed() : m.pool_voting_error_generic();
		} finally {
			busy = false;
		}
	}
</script>

<section class="rounded-box border border-base-300 bg-base-100 p-6" data-testid="pool-voting-panel">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 class="font-display text-2xl">{m.pool_voting_heading()}</h2>
		{#if cycle}
			<p class="text-sm opacity-75" data-testid="pool-cycle-meta">
				{cycle.title} ({m.pool_voting_cycle_closes()}
				{formatMediumDate(cycle.closes_at)})
			</p>
		{/if}
	</div>
	<p class="mt-2 rounded-box bg-base-200 p-3 text-sm" data-testid="pool-nonbinding-note">
		{m.pool_voting_nonbinding_note()}
	</p>

	{#if !cycle}
		<p class="mt-4 text-sm" data-testid="pool-no-cycle">{m.pool_voting_no_cycle()}</p>
	{:else if standingsQuery.isPending}
		<p class="mt-4 text-sm" role="status">{m.loading()}</p>
	{:else if (standingsQuery.data ?? []).length === 0}
		<p class="mt-4 text-sm" data-testid="pool-standings-empty">{m.pool_voting_empty()}</p>
	{:else}
		<form class="mt-4 flex flex-col gap-4" onsubmit={(event) => void submitVote(event)}>
			<ul class="divide-y rounded-box border border-base-300" data-testid="pool-standings-list">
				{#each standingsQuery.data ?? [] as standing (standing.project_id)}
					{const isCurrentVote = $derived(myVoteQuery.data?.project_id === standing.project_id)}
					{const isSelected = $derived(selectedProjectId === standing.project_id)}
					<li
						class="flex flex-wrap items-center justify-between gap-3 p-4"
						data-testid="pool-standing-row"
						data-project-id={standing.project_id}
					>
						<div class="flex flex-col gap-1">
							<div class="flex flex-wrap items-center gap-2">
								<a
									class="link font-semibold"
									href={resolve('/p/[id]', { id: standing.project_id })}
								>
									{standing.project_title}
								</a>
								<StatusBadge
									status={standing.project_status}
									label={statusLabel(standing.project_status)}
								/>
								{#if isCurrentVote}
									<span class="badge badge-sm badge-primary" data-testid="pool-your-pick">
										{m.pool_voting_your_pick()}
									</span>
								{/if}
							</div>
							{#if standing.owner_name}
								<span class="text-xs opacity-75">
									{m.project_owner_heading()}
									{standing.owner_name}
								</span>
							{/if}
						</div>

						<div class="flex flex-wrap items-center gap-3">
							<span class="text-sm font-semibold" data-testid="pool-standing-count">
								{standing.advisory_vote_count}
								{m.pool_voting_signals_label()}
							</span>
							{#if signedIn}
								<button
									class={isSelected ? 'btn btn-primary btn-xs' : 'btn btn-outline btn-xs'}
									type="button"
									disabled={busy}
									data-testid="pool-vote-select"
									onclick={() => {
										selectedProjectId = standing.project_id;
										notice = '';
										error = '';
									}}
								>
									{isSelected ? m.pool_voting_selected() : m.pool_voting_select()}
								</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>

			{#if signedIn}
				<label class="flex flex-col gap-1">
					<span class="text-sm font-semibold">{m.pool_voting_rationale_label()}</span>
					<textarea
						class="textarea-bordered textarea"
						maxlength={POOL_RATIONALE_MAX_LENGTH}
						placeholder={m.pool_voting_rationale_placeholder()}
						disabled={busy}
						bind:value={rationale}
						data-testid="pool-vote-rationale"></textarea>
				</label>

				<div class="flex flex-wrap gap-2">
					<button
						class="btn btn-primary"
						type="submit"
						disabled={busy || selectedProjectId.length === 0}
						data-testid="pool-vote-submit"
					>
						{myVoteQuery.data ? m.pool_voting_update() : m.pool_voting_submit()}
					</button>
					{#if myVoteQuery.data}
						<button
							class="btn btn-ghost"
							type="button"
							disabled={busy}
							data-testid="pool-vote-withdraw"
							onclick={() => void withdraw()}
						>
							{m.pool_voting_withdraw()}
						</button>
					{/if}
				</div>
			{:else}
				<a class="btn w-fit btn-outline" href={resolve('/sign-in')} data-testid="pool-vote-sign-in">
					{m.pool_voting_sign_in()}
				</a>
			{/if}

			{#if notice}
				<p class="text-sm text-success" role="status" data-testid="pool-vote-notice">{notice}</p>
			{/if}
			{#if error}
				<p class="text-sm text-error" role="alert" data-testid="pool-vote-error">{error}</p>
			{/if}
		</form>
	{/if}
</section>
