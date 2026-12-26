<!-- apps/web/src/routes/moderation/+page.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { resolve } from '$app/paths';
	import type { ModerationActionKind } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import { formatMediumDate } from '#lib/format.ts';
	import {
		moderationActionLabel,
		reportCategoryLabel,
		reportStatusLabel,
		statusLabel
	} from '#lib/labels.ts';
	import {
		MODERATION_REASON_MAX_LENGTH,
		MODERATION_REASON_MIN_LENGTH,
		PUBLIC_NOTICE_MAX_LENGTH,
		applyModerationAction,
		isStaffRole,
		listModerationActions,
		listModerationQueue,
		type ModerationQueueItem
	} from '#lib/moderation.ts';
	import { artifactBasename, readPublishingStatus } from '#lib/publishing.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	const isStaff = $derived(isStaffRole(auth.profile?.role));

	const statusQuery = createQuery(() => ({
		queryKey: ['publishing-status'],
		staleTime: 30_000,
		queryFn: () => readPublishingStatus()
	}));

	const moderationEnabled = $derived(statusQuery.data?.moderation_enabled === true);

	const queueQuery = createQuery(() => ({
		queryKey: ['moderation', 'reports'],
		enabled: auth.configured && auth.ready && isStaff && moderationEnabled,
		queryFn: () => listModerationQueue(m.moderation_load_error())
	}));

	const actionsQuery = createQuery(() => ({
		queryKey: ['moderation', 'actions'],
		enabled: auth.configured && auth.ready && isStaff && moderationEnabled,
		queryFn: () => listModerationActions(m.moderation_load_error())
	}));

	const openReports = $derived(
		(queueQuery.data ?? []).filter((item) => item.status === 'open' || item.status === 'reviewing')
	);
	const handledReports = $derived(
		(queueQuery.data ?? []).filter(
			(item) => item.status === 'resolved' || item.status === 'dismissed'
		)
	);

	let selectedAction = $state<Record<string, ModerationActionKind>>({});
	let reasonByReport = $state<Record<string, string>>({});
	let noticeByReport = $state<Record<string, string>>({});
	let busyReportId = $state<string | null>(null);
	let feedbackNotice = $state('');
	let feedbackError = $state('');

	function availableActions(report: ModerationQueueItem): ModerationActionKind[] {
		const options: ModerationActionKind[] = [];
		if (report.artifact_id) {
			if (
				report.artifact?.takedown_state === 'taken_down' ||
				report.artifact?.takedown_state === 'under_review'
			) {
				options.push('restore');
			} else {
				options.push('takedown');
			}
		}
		if (report.project?.status === 'halted') {
			options.push('unhalt_project');
		} else {
			options.push('halt_project');
		}
		options.push('dismiss_report');
		return options;
	}

	function currentAction(report: ModerationQueueItem): ModerationActionKind {
		const existing = selectedAction[report.id];
		const allowed = availableActions(report);
		if (existing && allowed.includes(existing)) return existing;
		return allowed[0] ?? 'dismiss_report';
	}

	async function apply(report: ModerationQueueItem) {
		feedbackNotice = '';
		feedbackError = '';
		const kind = currentAction(report);
		const reason = (reasonByReport[report.id] ?? '').trim();
		if (reason.length < MODERATION_REASON_MIN_LENGTH) {
			feedbackError = m.moderation_reason_too_short();
			return;
		}
		const publicNotice = (noticeByReport[report.id] ?? '').trim() || null;
		busyReportId = report.id;
		try {
			const result = await applyModerationAction({
				projectId: report.project_id,
				artifactId: kind === 'takedown' || kind === 'restore' ? report.artifact_id : null,
				reportId: report.id,
				kind,
				reason,
				publicNotice: kind === 'takedown' || kind === 'halt_project' ? publicNotice : null
			});
			if (result.status === 'applied') {
				reasonByReport[report.id] = '';
				noticeByReport[report.id] = '';
				feedbackNotice = m.moderation_applied();
				await Promise.all([
					queryClient.invalidateQueries({ queryKey: ['moderation', 'reports'] }),
					queryClient.invalidateQueries({ queryKey: ['moderation', 'actions'] }),
					queryClient.invalidateQueries({ queryKey: ['projects', report.project_id] }),
					queryClient.invalidateQueries({ queryKey: ['projects', report.project_id, 'artifacts'] })
				]);
				return;
			}
			if (result.status === 'too_short') {
				feedbackError = m.moderation_reason_too_short();
				return;
			}
			if (result.status === 'rejected' && result.detail) {
				feedbackError = result.detail;
				return;
			}
			feedbackError = m.moderation_error();
		} catch (caught) {
			console.error(caught);
			feedbackError = m.moderation_error();
		} finally {
			busyReportId = null;
		}
	}
</script>

<section data-testid="moderation-page">
	<h1 class="font-display text-4xl">{m.moderation_title()}</h1>
	<p class="mt-2 opacity-80">{m.moderation_lead()}</p>

	{#if !auth.ready || statusQuery.isPending}
		<p class="mt-6" role="status">{m.loading()}</p>
	{:else if !auth.session}
		<p class="mt-6">{m.moderation_sign_in()}</p>
		<a class="btn mt-4 btn-primary" href={resolve('/sign-in')}>{m.nav_sign_in()}</a>
	{:else if !isStaff}
		<p class="mt-6 text-error" role="alert" data-testid="moderation-forbidden">
			{m.moderation_forbidden()}
		</p>
	{:else if !moderationEnabled}
		<p class="mt-6" role="status" data-testid="moderation-disabled">
			{m.moderation_disabled()}
		</p>
	{:else}
		{#if feedbackNotice}
			<p class="mt-4 alert alert-success" role="status" data-testid="moderation-notice">
				{feedbackNotice}
			</p>
		{/if}
		{#if feedbackError}
			<p class="mt-4 alert alert-error" role="alert" data-testid="moderation-error">
				{feedbackError}
			</p>
		{/if}

		<section class="mt-8" data-testid="moderation-queue">
			<h2 class="font-display text-2xl">{m.moderation_queue_heading()}</h2>
			{#if queueQuery.isPending}
				<p class="mt-3" role="status">{m.loading()}</p>
			{:else if queueQuery.isError}
				<p class="mt-3 text-error" role="alert">{m.moderation_load_error()}</p>
			{:else if openReports.length === 0}
				<p class="mt-3" data-testid="moderation-queue-empty">{m.moderation_queue_empty()}</p>
			{:else}
				<ul class="mt-4 space-y-4">
					{#each openReports as report (report.id)}
						{const kind = $derived(currentAction(report))}
						<li
							class="rounded-box border border-base-300 p-4"
							data-testid="moderation-report-card"
							data-report-id={report.id}
						>
							<div class="flex flex-wrap items-start justify-between gap-2">
								<div class="space-y-1">
									<div class="flex flex-wrap items-center gap-2">
										<span class="badge badge-outline">{reportCategoryLabel(report.category)}</span>
										<span class="badge badge-ghost">{reportStatusLabel(report.status)}</span>
										<span class="text-sm opacity-70">{formatMediumDate(report.created_at)}</span>
									</div>
									<p class="font-semibold">
										<a class="link" href={resolve('/p/[id]', { id: report.project_id })}>
											{report.project?.title ?? report.project_id}
										</a>
										{#if report.project}
											<span class="ml-2 text-sm font-normal opacity-70">
												({statusLabel(report.project.status)})
											</span>
										{/if}
									</p>
									{#if report.artifact}
										<p class="text-sm opacity-80">
											{artifactBasename(report.artifact.path)}
										</p>
									{/if}
								</div>
							</div>

							<p class="mt-3 rounded-box bg-base-200 p-3 text-sm whitespace-pre-wrap">
								{report.body}
							</p>

							<form
								class="mt-4 grid gap-3"
								onsubmit={(event) => {
									event.preventDefault();
									void apply(report);
								}}
							>
								<label class="flex flex-col gap-1">
									<span class="text-sm font-semibold">{m.moderation_action_label()}</span>
									<select
										class="select-bordered select max-w-xs select-sm"
										value={kind}
										disabled={busyReportId === report.id}
										data-testid="moderation-action-kind"
										onchange={(event) => {
											selectedAction[report.id] = event.currentTarget.value as ModerationActionKind;
										}}
									>
										{#each availableActions(report) as option (option)}
											<option value={option}>{moderationActionLabel(option)}</option>
										{/each}
									</select>
								</label>

								<label class="flex flex-col gap-1">
									<span class="text-sm font-semibold">{m.moderation_reason_label()}</span>
									<textarea
										class="textarea-bordered textarea min-h-20 text-sm"
										minlength={MODERATION_REASON_MIN_LENGTH}
										maxlength={MODERATION_REASON_MAX_LENGTH}
										required
										disabled={busyReportId === report.id}
										value={reasonByReport[report.id] ?? ''}
										data-testid="moderation-reason"
										oninput={(event) => {
											reasonByReport[report.id] = event.currentTarget.value;
										}}></textarea>
									<span class="text-xs opacity-70">{m.moderation_reason_help()}</span>
								</label>

								{#if kind === 'takedown' || kind === 'halt_project'}
									<label class="flex flex-col gap-1">
										<span class="text-sm font-semibold">{m.moderation_public_notice_label()}</span>
										<input
											class="input-bordered input input-sm"
											maxlength={PUBLIC_NOTICE_MAX_LENGTH}
											disabled={busyReportId === report.id}
											value={noticeByReport[report.id] ?? ''}
											data-testid="moderation-public-notice"
											oninput={(event) => {
												noticeByReport[report.id] = event.currentTarget.value;
											}}
										/>
										<span class="text-xs opacity-70">{m.moderation_public_notice_help()}</span>
									</label>
								{/if}

								<div>
									<button
										class="btn btn-primary btn-sm"
										type="submit"
										disabled={busyReportId === report.id}
										data-testid="moderation-apply"
									>
										{m.moderation_apply()}
									</button>
								</div>
							</form>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		{#if handledReports.length > 0}
			<section class="mt-8" data-testid="moderation-resolved">
				<h2 class="font-display text-2xl">{m.moderation_resolved_heading()}</h2>
				<ul class="mt-3 divide-y divide-base-300">
					{#each handledReports as report (report.id)}
						<li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
							<span>
								{report.project?.title ?? report.project_id}
								({reportCategoryLabel(report.category)})
							</span>
							<span class="badge badge-ghost badge-sm">{reportStatusLabel(report.status)}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section class="mt-8" data-testid="moderation-audit-log">
			<h2 class="font-display text-2xl">{m.moderation_audit_heading()}</h2>
			{#if actionsQuery.isPending}
				<p class="mt-2" role="status">{m.loading()}</p>
			{:else if (actionsQuery.data ?? []).length === 0}
				<p class="mt-2">{m.moderation_audit_empty()}</p>
			{:else}
				<ul class="mt-3 space-y-2">
					{#each actionsQuery.data ?? [] as action (action.id)}
						<li class="rounded-box border border-base-300 p-3 text-sm" data-testid="audit-entry">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="font-semibold">{moderationActionLabel(action.kind)}</span>
								<span class="opacity-70">{formatMediumDate(action.created_at)}</span>
							</div>
							<p class="mt-1">{action.reason}</p>
							{#if action.public_notice}
								<p class="mt-1 text-xs opacity-80">{action.public_notice}</p>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</section>
