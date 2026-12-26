<!-- apps/web/src/lib/porch/RevisionDiff.svelte -->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import { createQuery } from '@tanstack/svelte-query';
	import { formatDatasetSize } from '@stoa/ui';
	import type { PublishedArtifact } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import {
		computeLineDiff,
		decodeUtf8Text,
		diffRevisionManifests,
		MAX_DIFF_BYTES,
		pickDefaultRevisionPair,
		type LineDiffResult,
		type ManifestChangeStatus,
		type ManifestDiffEntry
	} from '#lib/diff.ts';
	import { artifactKindLabel } from '#lib/labels.ts';
	import { listRevisions } from '#lib/projects.ts';
	import {
		listPublishedArtifacts,
		requestArtifactDownload,
		sha256HexFromBytes
	} from '#lib/publishing.ts';
	import { labelRevisions } from '#lib/revisions.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		projectHalted: boolean;
		publishingEnabled: boolean;
		selectedFromHash?: string;
		selectedToHash?: string;
	}

	type ReadyLineDiff = Extract<LineDiffResult, { status: 'ready' }>;

	type FileDiffState =
		| { status: 'loading' }
		| { status: 'ready'; diff: ReadyLineDiff }
		| { status: 'note'; message: string }
		| { status: 'error'; message: string };

	type FetchTextResult =
		| { ok: true; text: string }
		| {
				ok: false;
				reason:
					| 'aborted'
					| 'unavailable'
					| 'halted'
					| 'not_set_up'
					| 'too_large'
					| 'binary'
					| 'integrity'
					| 'error';
		  };

	let {
		projectId,
		projectHalted,
		publishingEnabled,
		selectedFromHash = '',
		selectedToHash = ''
	}: Props = $props();

	let chosenFromHash = $state('');
	let chosenToHash = $state('');
	let openDiffs = $state<Record<string, FileDiffState>>({});
	let generation = 0;
	const activeControllers: Record<string, AbortController> = Object.create(null);

	const revisionQuery = createQuery(() => ({
		queryKey: ['revisions', projectId],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listRevisions(projectId, m.project_revisions_error())
	}));

	const artifactQuery = createQuery(() => ({
		queryKey: ['projects', projectId, 'artifacts'],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listPublishedArtifacts(projectId, m.artifacts_error())
	}));

	const revisions = $derived(labelRevisions(revisionQuery.data ?? []));
	const artifacts = $derived(artifactQuery.data ?? []);
	const defaultPair = $derived(pickDefaultRevisionPair(revisions, artifacts));
	const fromHash = $derived(chosenFromHash || defaultPair?.fromHash || '');
	const toHash = $derived(chosenToHash || defaultPair?.toHash || '');
	const fromId = $derived(
		revisions.find((revision) => revision.commit_hash === fromHash)?.id ?? ''
	);
	const toId = $derived(revisions.find((revision) => revision.commit_hash === toHash)?.id ?? '');
	const sameRevision = $derived(fromHash.length > 0 && fromHash === toHash);
	const manifestDiff = $derived.by(() => {
		if (!fromHash || !toHash || sameRevision) return null;
		return diffRevisionManifests(artifacts, fromHash, toHash);
	});

	function resetDiffState() {
		generation += 1;
		for (const key of Object.keys(activeControllers)) {
			activeControllers[key]?.abort();
			delete activeControllers[key];
		}
		openDiffs = {};
	}

	$effect(() => {
		if (selectedFromHash && selectedToHash) {
			chosenFromHash = selectedFromHash;
			chosenToHash = selectedToHash;
			resetDiffState();
		}
	});

	onDestroy(() => {
		resetDiffState();
	});

	function selectFromById(id: string) {
		const match = revisions.find((revision) => revision.id === id);
		if (!match) return;
		chosenFromHash = match.commit_hash;
		resetDiffState();
	}

	function selectToById(id: string) {
		const match = revisions.find((revision) => revision.id === id);
		if (!match) return;
		chosenToHash = match.commit_hash;
		resetDiffState();
	}

	function swapRevisions() {
		const previousFrom = fromHash;
		const previousTo = toHash;
		chosenFromHash = previousTo;
		chosenToHash = previousFrom;
		resetDiffState();
	}

	function statusLabel(status: ManifestChangeStatus): string {
		if (status === 'added') return m.diff_status_added();
		if (status === 'removed') return m.diff_status_removed();
		if (status === 'changed') return m.diff_status_changed();
		return m.diff_status_unchanged();
	}

	function statusBadgeClass(status: ManifestChangeStatus): string {
		if (status === 'added') return 'badge-success';
		if (status === 'removed') return 'badge-error';
		if (status === 'changed') return 'badge-warning';
		return 'badge-ghost';
	}

	function formatSizeDelta(delta: number): string {
		if (delta === 0) return '0 B';
		const prefix = delta > 0 ? '+' : '-';
		return `${prefix}${formatDatasetSize(Math.abs(delta))}`;
	}

	function noteForIneligible(entry: ManifestDiffEntry): string | null {
		if (entry.inlineDiffEligibility === 'unavailable') return m.diff_unavailable();
		if (entry.inlineDiffEligibility === 'binary_kind') return m.diff_binary_note();
		if (entry.inlineDiffEligibility === 'too_large') return m.diff_too_large_note();
		return null;
	}

	async function fetchArtifactText(
		artifact: PublishedArtifact,
		signal: AbortSignal
	): Promise<FetchTextResult> {
		if (artifact.size_bytes > MAX_DIFF_BYTES) return { ok: false, reason: 'too_large' };
		const download = await requestArtifactDownload(artifact.id);
		if (signal.aborted) return { ok: false, reason: 'aborted' };
		if (download.status === 'unavailable') return { ok: false, reason: 'unavailable' };
		if (download.status === 'halted') return { ok: false, reason: 'halted' };
		if (download.status === 'not_set_up') return { ok: false, reason: 'not_set_up' };
		if (download.status !== 'ready') return { ok: false, reason: 'error' };
		if (download.sizeBytes > MAX_DIFF_BYTES) return { ok: false, reason: 'too_large' };

		try {
			const response = await fetch(download.url, {
				method: 'GET',
				signal,
				referrerPolicy: 'no-referrer'
			});
			if (!response.ok) return { ok: false, reason: 'error' };
			const buffer = await response.arrayBuffer();
			if (signal.aborted) return { ok: false, reason: 'aborted' };
			const bytes = new Uint8Array(buffer);
			if (bytes.byteLength > MAX_DIFF_BYTES) return { ok: false, reason: 'too_large' };

			const digest = await sha256HexFromBytes(bytes);
			if (signal.aborted) return { ok: false, reason: 'aborted' };
			if (digest && artifact.oid && digest !== artifact.oid) {
				return { ok: false, reason: 'integrity' };
			}

			const decoded = decodeUtf8Text(bytes, MAX_DIFF_BYTES);
			if (!decoded.ok) return { ok: false, reason: decoded.reason };
			return { ok: true, text: decoded.text };
		} catch (caught) {
			if (signal.aborted) return { ok: false, reason: 'aborted' };
			console.error(caught);
			return { ok: false, reason: 'error' };
		}
	}

	function messageForFetchFailure(
		reason: Exclude<Extract<FetchTextResult, { ok: false }>['reason'], 'aborted'>
	): { kind: 'note' | 'error'; message: string } {
		if (reason === 'unavailable') return { kind: 'note', message: m.diff_unavailable() };
		if (reason === 'halted') return { kind: 'note', message: m.diff_halted() };
		if (reason === 'not_set_up') return { kind: 'note', message: m.diff_publishing_disabled() };
		if (reason === 'too_large') return { kind: 'note', message: m.diff_too_large_note() };
		if (reason === 'binary') return { kind: 'note', message: m.diff_binary_note() };
		if (reason === 'integrity') return { kind: 'error', message: m.diff_integrity_error() };
		return { kind: 'error', message: m.diff_load_error() };
	}

	async function toggleFileDiff(entry: ManifestDiffEntry) {
		const path = entry.path;
		if (openDiffs[path]) {
			activeControllers[path]?.abort();
			delete activeControllers[path];
			const next = { ...openDiffs };
			delete next[path];
			openDiffs = next;
			return;
		}

		if (projectHalted) {
			openDiffs = { ...openDiffs, [path]: { status: 'note', message: m.diff_halted() } };
			return;
		}
		if (!publishingEnabled) {
			openDiffs = {
				...openDiffs,
				[path]: { status: 'note', message: m.diff_publishing_disabled() }
			};
			return;
		}

		const currentGeneration = generation;
		const controller = new AbortController();
		activeControllers[path]?.abort();
		activeControllers[path] = controller;
		openDiffs = { ...openDiffs, [path]: { status: 'loading' } };

		try {
			const [beforeRes, afterRes] = await Promise.all([
				entry.before
					? fetchArtifactText(entry.before, controller.signal)
					: Promise.resolve<FetchTextResult>({ ok: true, text: '' }),
				entry.after
					? fetchArtifactText(entry.after, controller.signal)
					: Promise.resolve<FetchTextResult>({ ok: true, text: '' })
			]);

			if (controller.signal.aborted || currentGeneration !== generation) return;

			if (!beforeRes.ok) {
				if (beforeRes.reason === 'aborted') return;
				const mapped = messageForFetchFailure(beforeRes.reason);
				openDiffs = { ...openDiffs, [path]: { status: mapped.kind, message: mapped.message } };
				return;
			}
			if (!afterRes.ok) {
				if (afterRes.reason === 'aborted') return;
				const mapped = messageForFetchFailure(afterRes.reason);
				openDiffs = { ...openDiffs, [path]: { status: mapped.kind, message: mapped.message } };
				return;
			}

			const diff = computeLineDiff(beforeRes.text, afterRes.text);
			if (diff.status === 'too_large') {
				openDiffs = { ...openDiffs, [path]: { status: 'note', message: m.diff_too_large_note() } };
				return;
			}
			if (diff.status === 'too_complex') {
				openDiffs = {
					...openDiffs,
					[path]: { status: 'note', message: m.diff_too_complex_note() }
				};
				return;
			}
			openDiffs = { ...openDiffs, [path]: { status: 'ready', diff } };
		} finally {
			if (activeControllers[path] === controller) {
				delete activeControllers[path];
			}
		}
	}
</script>

<section id="revision-diff" class="mt-10" data-testid="revision-diff">
	<h2 class="font-display text-2xl">{m.diff_heading()}</h2>
	<p class="mt-1 text-sm opacity-80">{m.diff_lead()}</p>

	{#if revisionQuery.isPending || artifactQuery.isPending}
		<p class="mt-4" role="status">{m.loading()}</p>
	{:else if revisionQuery.isError}
		<p class="mt-4 text-error" role="alert">{m.project_revisions_error()}</p>
	{:else if artifactQuery.isError}
		<p class="mt-4 text-error" role="alert">{m.artifacts_error()}</p>
	{:else if revisions.length < 2}
		<p class="mt-4 text-sm opacity-80" data-testid="diff-needs-two">{m.diff_needs_two()}</p>
	{:else}
		<div class="mt-4 flex flex-wrap items-end gap-3">
			<label class="flex min-w-60 flex-1 flex-col gap-1">
				<span class="text-sm font-semibold">{m.diff_from_label()}</span>
				<select
					class="select-bordered select"
					value={fromId}
					data-testid="diff-from-select"
					onchange={(event) => selectFromById(event.currentTarget.value)}
				>
					{#each revisions as revision (revision.id)}
						<option value={revision.id}>{revision.label}</option>
					{/each}
				</select>
			</label>
			<label class="flex min-w-60 flex-1 flex-col gap-1">
				<span class="text-sm font-semibold">{m.diff_to_label()}</span>
				<select
					class="select-bordered select"
					value={toId}
					data-testid="diff-to-select"
					onchange={(event) => selectToById(event.currentTarget.value)}
				>
					{#each revisions as revision (revision.id)}
						<option value={revision.id}>{revision.label}</option>
					{/each}
				</select>
			</label>
			<button class="btn btn-outline" type="button" data-testid="diff-swap" onclick={swapRevisions}>
				{m.diff_swap()}
			</button>
		</div>

		{#if sameRevision}
			<p class="mt-4 text-sm opacity-80" data-testid="diff-same-revision">
				{m.diff_same_revision()}
			</p>
		{:else if manifestDiff}
			{#if manifestDiff.summary.fromCount === 0 && manifestDiff.summary.toCount === 0}
				<p class="mt-4 rounded-box bg-base-200 p-4 text-sm" data-testid="diff-no-published-files">
					{m.diff_no_published_files()}
				</p>
			{:else}
				<div class="mt-4 flex flex-wrap items-center gap-2 text-sm" data-testid="diff-summary">
					{#if manifestDiff.summary.changed > 0}
						<span class="badge badge-sm badge-warning">
							{m.diff_summary_changed({ count: manifestDiff.summary.changed })}
						</span>
					{/if}
					{#if manifestDiff.summary.added > 0}
						<span class="badge badge-sm badge-success">
							{m.diff_summary_added({ count: manifestDiff.summary.added })}
						</span>
					{/if}
					{#if manifestDiff.summary.removed > 0}
						<span class="badge badge-sm badge-error">
							{m.diff_summary_removed({ count: manifestDiff.summary.removed })}
						</span>
					{/if}
					{#if manifestDiff.summary.unchanged > 0}
						<span class="badge badge-ghost badge-sm">
							{m.diff_summary_unchanged({ count: manifestDiff.summary.unchanged })}
						</span>
					{/if}
				</div>

				{#if manifestDiff.summary.changed === 0 && manifestDiff.summary.added === 0 && manifestDiff.summary.removed === 0}
					<p class="mt-3 text-sm opacity-80" data-testid="diff-no-changes">
						{m.diff_no_changes()}
					</p>
				{/if}

				<ul class="mt-4 space-y-3" data-testid="diff-file-list">
					{#each manifestDiff.entries as entry (entry.path)}
						{const fileState = $derived(openDiffs[entry.path])}
						{const ineligibleNote = $derived(noteForIneligible(entry))}
						<li
							class="rounded-box border border-base-300 bg-base-100 p-4"
							data-testid="diff-file-item"
							data-diff-path={entry.path}
							data-diff-status={entry.status}
						>
							<div class="flex flex-wrap items-center justify-between gap-3">
								<div class="space-y-1">
									<p class="font-mono text-sm font-semibold break-all">{entry.path}</p>
									<div class="flex flex-wrap items-center gap-2 text-xs opacity-80">
										<span class="badge badge-sm {statusBadgeClass(entry.status)}">
											{statusLabel(entry.status)}
										</span>
										<span class="badge badge-outline badge-sm">
											{artifactKindLabel(entry.kind)}
										</span>
										{#if entry.status !== 'unchanged'}
											<span>{formatSizeDelta(entry.sizeDelta)}</span>
										{:else if entry.after}
											<span>{formatDatasetSize(entry.after.size_bytes)}</span>
										{/if}
									</div>
								</div>

								{#if entry.inlineDiffEligibility === 'eligible'}
									<button
										class="btn btn-outline btn-sm"
										type="button"
										data-testid="diff-toggle-btn"
										onclick={() => void toggleFileDiff(entry)}
									>
										{fileState ? m.diff_hide_changes() : m.diff_view_changes()}
									</button>
								{/if}
							</div>

							{#if ineligibleNote}
								<p class="mt-2 text-sm opacity-75">{ineligibleNote}</p>
							{/if}

							{#if fileState?.status === 'loading'}
								<p class="mt-3 text-sm" role="status">{m.diff_loading_file()}</p>
							{:else if fileState?.status === 'note'}
								<p class="mt-3 rounded-box bg-base-200 p-3 text-sm" role="status">
									{fileState.message}
								</p>
							{:else if fileState?.status === 'error'}
								<p class="mt-3 text-sm text-error" role="alert">{fileState.message}</p>
							{:else if fileState?.status === 'ready'}
								{#if fileState.diff.identical}
									<p class="mt-3 text-sm opacity-80">{m.diff_identical_content()}</p>
								{:else}
									<div class="mt-3 space-y-3" data-testid="diff-hunk-container">
										<p class="text-xs font-semibold opacity-75">
											{m.diff_stats({
												added: fileState.diff.additions,
												removed: fileState.diff.deletions
											})}
										</p>
										{#each fileState.diff.hunks as hunk, hunkIndex (hunkIndex)}
											<div class="overflow-x-auto rounded-box border border-base-300">
												<div class="bg-base-200 px-3 py-1.5 text-xs font-semibold opacity-75">
													{m.diff_hunk_label({
														oldStart: hunk.oldStart || 1,
														newStart: hunk.newStart || 1
													})}
												</div>
												<div class="font-mono text-xs leading-relaxed">
													{#each hunk.lines as line, lineIndex (lineIndex)}
														<div
															class="grid grid-cols-[3rem_3rem_1.5rem_1fr] px-2 py-0.5 {line.kind ===
															'add'
																? 'bg-success/15'
																: line.kind === 'remove'
																	? 'bg-error/15'
																	: ''}"
															data-diff-line-kind={line.kind}
														>
															<span class="pr-2 text-right tabular-nums opacity-50 select-none">
																{line.oldLine ?? ''}
															</span>
															<span class="pr-2 text-right tabular-nums opacity-50 select-none">
																{line.newLine ?? ''}
															</span>
															<span class="text-center font-bold select-none">
																{line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
															</span>
															<span class="break-words whitespace-pre-wrap">{line.text}</span>
														</div>
													{/each}
												</div>
											</div>
										{/each}
									</div>
								{/if}
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	{/if}
</section>
