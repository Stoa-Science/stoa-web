<!-- apps/web/src/lib/porch/PublishedArtifacts.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { formatDatasetSize } from '@stoa/ui';
	import type { PublishedArtifact } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import { formatMediumDate } from '#lib/format.ts';
	import { artifactKindLabel, licenseLabel } from '#lib/labels.ts';
	import { languageLabel } from '#lib/languages.ts';
	import { listRevisions } from '#lib/projects.ts';
	import {
		artifactBasename,
		listPublishedArtifacts,
		partitionPublishedArtifacts,
		requestArtifactDownload
	} from '#lib/publishing.ts';
	import { labelRevisions, revisionLabelsByHash } from '#lib/revisions.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		projectHalted: boolean;
		publishingEnabled: boolean;
		canReport?: boolean;
		onreport?: (artifact: PublishedArtifact) => void;
	}

	let {
		projectId,
		projectHalted,
		publishingEnabled,
		canReport = false,
		onreport
	}: Props = $props();

	let downloadingId = $state<string | null>(null);
	let downloadError = $state('');

	const query = createQuery(() => ({
		queryKey: ['projects', projectId, 'artifacts'],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listPublishedArtifacts(projectId, m.artifacts_error())
	}));

	const revisionQuery = createQuery(() => ({
		queryKey: ['revisions', projectId],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listRevisions(projectId, m.project_revisions_error())
	}));

	const artifacts = $derived(query.data ?? []);
	const revisions = $derived(revisionQuery.data ?? []);
	const partitioned = $derived(partitionPublishedArtifacts(artifacts, revisions));
	const revisionLabelByHash = $derived(revisionLabelsByHash(labelRevisions(revisions)));
	const showSection = $derived(
		query.isError || artifacts.length > 0 || (publishingEnabled && !query.isPending)
	);

	function isUnavailable(artifact: PublishedArtifact): boolean {
		return artifact.takedown_state === 'taken_down' || artifact.takedown_state === 'under_review';
	}

	function tombstoneText(artifact: PublishedArtifact): string {
		if (artifact.takedown_notice && artifact.takedown_notice.trim().length > 0) {
			return artifact.takedown_notice;
		}
		if (artifact.takedown_state === 'under_review') {
			return m.artifact_under_review_default();
		}
		return m.artifact_takedown_default();
	}

	async function download(artifact: PublishedArtifact) {
		downloadError = '';
		downloadingId = artifact.id;
		try {
			const result = await requestArtifactDownload(artifact.id);
			if (result.status === 'ready') {
				const link = document.createElement('a');
				link.href = result.url;
				link.rel = 'noopener noreferrer';
				link.download = result.filename;
				document.body.append(link);
				link.click();
				link.remove();
				return;
			}
			if (result.status === 'unavailable') {
				downloadError = result.takedownNotice || m.artifact_unavailable();
				return;
			}
			if (result.status === 'halted') {
				downloadError = m.artifact_project_halted();
				return;
			}
			downloadError = m.artifact_download_error();
		} catch (caught) {
			console.error(caught);
			downloadError = m.artifact_download_error();
		} finally {
			downloadingId = null;
		}
	}
</script>

{#if showSection}
	<section class="mt-8" data-testid="published-artifacts">
		<h2 class="font-display text-2xl">{m.artifacts_heading()}</h2>
		{#if projectHalted}
			<p class="mt-2 text-sm text-secondary" role="status" data-testid="artifacts-halted-note">
				{m.artifact_project_halted()}
			</p>
		{/if}
		{#if query.isError}
			<p class="mt-2 text-error" role="alert">{m.artifacts_error()}</p>
		{:else if artifacts.length === 0}
			<p class="mt-2" data-testid="artifacts-empty">{m.artifacts_empty()}</p>
		{:else}
			{#snippet artifactCard(artifact: PublishedArtifact, testId: string)}
				<li
					class="rounded-box border border-base-300 p-4"
					data-testid={testId}
					data-artifact-id={artifact.id}
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="space-y-1">
							<p class="font-semibold" data-testid="artifact-name">
								{artifactBasename(artifact.path)}
							</p>
							<div class="flex flex-wrap items-center gap-2 text-sm opacity-80">
								<span class="badge badge-outline badge-sm">{artifactKindLabel(artifact.kind)}</span>
								{#if revisionLabelByHash[artifact.commit_hash]}
									<span class="badge badge-ghost badge-sm" data-testid="artifact-revision">
										{revisionLabelByHash[artifact.commit_hash]}
									</span>
								{/if}
								<span>{formatDatasetSize(artifact.size_bytes)}</span>
								<span class="badge badge-ghost badge-sm">{licenseLabel(artifact.license)}</span>
								<span class="badge badge-ghost badge-sm">
									{languageLabel(artifact.language_code)}
								</span>
								<span>{formatMediumDate(artifact.created_at)}</span>
							</div>
						</div>
						<div class="flex flex-wrap items-center gap-2">
							{#if !isUnavailable(artifact) && !projectHalted && publishingEnabled}
								<button
									class="btn btn-outline btn-sm"
									type="button"
									disabled={downloadingId === artifact.id}
									data-testid="artifact-download"
									onclick={() => void download(artifact)}
								>
									{downloadingId === artifact.id ? m.artifact_downloading() : m.artifact_download()}
								</button>
							{/if}
							{#if canReport && onreport && !isUnavailable(artifact)}
								<button
									class="btn btn-ghost btn-sm"
									type="button"
									data-testid="artifact-report"
									onclick={() => onreport(artifact)}
								>
									{m.report_artifact_button()}
								</button>
							{/if}
						</div>
					</div>
					{#if isUnavailable(artifact)}
						<p
							class="mt-3 rounded-box bg-base-200 p-3 text-sm"
							role="status"
							data-testid="artifact-tombstone"
						>
							{tombstoneText(artifact)}
						</p>
					{/if}
				</li>
			{/snippet}

			<ul class="mt-3 space-y-3">
				{#each partitioned.current as artifact (artifact.id)}
					{@render artifactCard(artifact, 'artifact-item')}
				{/each}
			</ul>

			{#if partitioned.earlier.length > 0}
				<details class="mt-4" data-testid="earlier-artifacts">
					<summary class="cursor-pointer text-sm font-semibold opacity-80 hover:opacity-100">
						{m.artifacts_earlier_versions({ count: partitioned.earlier.length })}
					</summary>
					<ul class="mt-3 space-y-3">
						{#each partitioned.earlier as artifact (artifact.id)}
							{@render artifactCard(artifact, 'earlier-artifact-item')}
						{/each}
					</ul>
				</details>
			{/if}
		{/if}
		{#if downloadError}
			<p class="mt-3 text-error" role="alert" data-testid="artifact-download-error">
				{downloadError}
			</p>
		{/if}
	</section>
{/if}
