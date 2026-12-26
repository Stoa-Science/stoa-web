<!-- apps/web/src/routes/dashboard/+page.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { StatusBadge } from '@stoa/ui';
	import { auth } from '#lib/auth.svelte.ts';
	import {
		listMyCoAuthoredProjects,
		listMyContributorInvites,
		respondToContributorInvite
	} from '#lib/collaboration.ts';
	import { contributorRoleLabel, statusLabel } from '#lib/labels.ts';
	import { listMyProjects } from '#lib/projects.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';
	import AccountEmailCard from './AccountEmailCard.svelte';
	import PayoutAccountCard from './PayoutAccountCard.svelte';
	import ProfileForm from './ProfileForm.svelte';

	let inviteBusyId = $state<string | null>(null);
	let inviteNotice = $state('');
	let inviteError = $state('');

	const query = createQuery(() => ({
		queryKey: ['projects', 'mine', auth.session?.user.id ?? ''],
		enabled: auth.ready && auth.session != null,
		queryFn: () => listMyProjects(auth.session?.user.id ?? '', m.explore_error())
	}));
	const invitesQuery = createQuery(() => ({
		queryKey: ['contributors', 'invites', auth.session?.user.id ?? ''],
		enabled: auth.ready && auth.session != null,
		queryFn: () => listMyContributorInvites(auth.session?.user.id ?? '')
	}));
	const coAuthoredQuery = createQuery(() => ({
		queryKey: ['contributors', 'coauthored', auth.session?.user.id ?? ''],
		enabled: auth.ready && auth.session != null,
		queryFn: () => listMyCoAuthoredProjects(auth.session?.user.id ?? '')
	}));

	async function handleInvite(
		contributorId: string,
		projectId: string,
		decision: 'accepted' | 'declined'
	) {
		inviteBusyId = contributorId;
		inviteNotice = '';
		inviteError = '';
		try {
			const result = await respondToContributorInvite(contributorId, decision);
			if (result === 'updated') {
				inviteNotice = m.dashboard_invite_updated();
				const userId = auth.session?.user.id ?? '';
				await Promise.all([
					queryClient.invalidateQueries({ queryKey: ['contributors', 'invites', userId] }),
					queryClient.invalidateQueries({ queryKey: ['contributors', 'coauthored', userId] }),
					queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'contributors'] })
				]);
				return;
			}
			inviteError = m.dashboard_invite_error();
		} finally {
			inviteBusyId = null;
		}
	}

	async function signOut() {
		await auth.signOut();
		queryClient.clear();
		await goto(resolve('/'));
	}
</script>

<section data-testid="dashboard-page">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<h1 class="font-display text-4xl">{m.dashboard_title()}</h1>
		{#if auth.session}
			<div class="flex flex-wrap items-center gap-2">
				<a class="btn btn-outline btn-sm" href={resolve('/auth/mfa')} data-testid="manage-mfa">
					{m.dashboard_manage_mfa()}
				</a>
				<button class="btn btn-ghost" type="button" data-testid="sign-out" onclick={signOut}>
					{m.dashboard_sign_out()}
				</button>
			</div>
		{/if}
	</div>

	{#if auth.ready && !auth.session}
		<p class="mt-6">{m.dashboard_need_sign_in()}</p>
		<a class="btn mt-4 btn-primary" href={resolve('/sign-in')}>{m.nav_sign_in()}</a>
	{:else if auth.session}
		{#if auth.profile && !auth.profile.orcid_id}
			<button
				class="btn mt-6 btn-outline"
				type="button"
				data-testid="link-orcid"
				onclick={() => auth.linkOrcid()}
			>
				{m.dashboard_link_orcid()}
			</button>
		{/if}

		{#if auth.profile}
			<ProfileForm profile={auth.profile} />
			<AccountEmailCard />
			<PayoutAccountCard userId={auth.session.user.id} hasOrcid={Boolean(auth.profile.orcid_id)} />
		{/if}

		{#if (invitesQuery.data ?? []).length > 0 || inviteNotice || inviteError}
			<section class="mt-10" data-testid="dashboard-invites">
				<h2 class="font-display text-2xl">{m.dashboard_invites_heading()}</h2>
				<p class="mt-1 text-sm opacity-80">{m.dashboard_invites_help()}</p>
				{#if inviteNotice}
					<p class="mt-2 text-sm text-success" role="status" data-testid="invite-notice">
						{inviteNotice}
					</p>
				{/if}
				{#if inviteError}
					<p class="mt-2 text-sm text-error" role="alert" data-testid="invite-error">
						{inviteError}
					</p>
				{/if}
				{#if (invitesQuery.data ?? []).length > 0}
					<ul class="mt-4 divide-y rounded-box border border-base-300 bg-base-100">
						{#each invitesQuery.data ?? [] as invite (invite.id)}
							<li
								class="flex flex-wrap items-center justify-between gap-3 p-4"
								data-testid="dashboard-invite-item"
							>
								<div>
									<a
										class="font-display link text-xl"
										href={resolve('/p/[id]', { id: invite.project.id })}
									>
										{invite.project.title}
									</a>
									<div class="mt-1 flex flex-wrap items-center gap-2 text-sm">
										<span class="badge badge-outline badge-sm">
											{contributorRoleLabel(invite.role)}
										</span>
										{#if invite.project.owner_name}
											<span class="opacity-75">
												{m.project_owner_heading()}
												{invite.project.owner_name}
											</span>
										{/if}
									</div>
									{#if invite.contribution_note}
										<p class="mt-1 text-xs opacity-75">{invite.contribution_note}</p>
									{/if}
								</div>
								<div class="flex flex-wrap gap-2">
									<button
										class="btn btn-primary btn-sm"
										type="button"
										disabled={inviteBusyId === invite.id}
										data-testid="invite-accept"
										onclick={() => void handleInvite(invite.id, invite.project_id, 'accepted')}
									>
										{m.dashboard_invite_accept()}
									</button>
									<button
										class="btn btn-ghost btn-sm"
										type="button"
										disabled={inviteBusyId === invite.id}
										data-testid="invite-decline"
										onclick={() => void handleInvite(invite.id, invite.project_id, 'declined')}
									>
										{m.dashboard_invite_decline()}
									</button>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		<div class="mt-10 flex items-center justify-between gap-3">
			<h2 class="font-display text-2xl">{m.nav_explore()}</h2>
			<a class="btn btn-primary" href={resolve('/projects/new')} data-testid="dashboard-new">
				{m.dashboard_new()}
			</a>
		</div>

		{#if query.isPending}
			<p class="mt-4" role="status">{m.loading()}</p>
		{:else if (query.data ?? []).length === 0}
			<p class="mt-4" data-testid="dashboard-empty">{m.dashboard_empty()}</p>
		{:else}
			<ul class="mt-4 divide-y" data-testid="dashboard-list">
				{#each query.data ?? [] as project (project.id)}
					<li class="flex items-center justify-between gap-3 py-3">
						<a class="font-display text-xl" href={resolve('/p/[id]', { id: project.id })}>
							{project.title}
						</a>
						<StatusBadge status={project.status} label={statusLabel(project.status)} />
					</li>
				{/each}
			</ul>
		{/if}

		{#if (coAuthoredQuery.data ?? []).length > 0}
			<section class="mt-10" data-testid="dashboard-coauthored">
				<h2 class="font-display text-2xl">{m.dashboard_coauthored_heading()}</h2>
				<ul class="mt-4 divide-y">
					{#each coAuthoredQuery.data ?? [] as credit (credit.id)}
						<li
							class="flex flex-wrap items-center justify-between gap-3 py-3"
							data-testid="dashboard-coauthored-item"
						>
							<div class="flex flex-wrap items-center gap-2">
								<a
									class="font-display text-xl"
									href={resolve('/p/[id]', { id: credit.project.id })}
								>
									{credit.project.title}
								</a>
								<span class="badge badge-outline badge-sm">
									{contributorRoleLabel(credit.role)}
								</span>
							</div>
							<StatusBadge
								status={credit.project.status}
								label={statusLabel(credit.project.status)}
							/>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</section>
