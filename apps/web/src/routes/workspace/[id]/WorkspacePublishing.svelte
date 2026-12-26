<!-- apps/web/src/routes/workspace/[id]/WorkspacePublishing.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { formatDatasetSize } from '@stoa/ui';
	import {
		isProjectLicense,
		type ArtifactKind,
		type ProjectLicense,
		type PublishingStatus
	} from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import { artifactKindLabel, licenseLabel } from '#lib/labels.ts';
	import { listRevisions } from '#lib/projects.ts';
	import {
		artifactBasename,
		datasetPathForFilename,
		listPublishedArtifacts,
		partitionPublishedArtifacts,
		publishArtifactFile,
		type PublishArtifactResult,
		type UploadStage
	} from '#lib/publishing.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		projectHalted: boolean;
		license: ProjectLicense | '';
		languageCode: string;
		manuscript: string;
		status: PublishingStatus;
	}

	let { projectId, projectHalted, license, languageCode, manuscript, status }: Props = $props();

	let uploadKind = $state<'dataset' | 'supplement'>('dataset');
	let busy = $state(false);
	let stage = $state<UploadStage | null>(null);
	let notice = $state('');
	let error = $state('');
	let tooLargeMessage = $state('');

	const artifactsQuery = createQuery(() => ({
		queryKey: ['projects', projectId, 'artifacts'],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listPublishedArtifacts(projectId, m.artifacts_error())
	}));
	const revisionsQuery = createQuery(() => ({
		queryKey: ['revisions', projectId],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listRevisions(projectId, m.project_revisions_error())
	}));
	const currentArtifacts = $derived(
		partitionPublishedArtifacts(artifactsQuery.data ?? [], revisionsQuery.data ?? []).current
	);

	const stageLabel = $derived.by(() => {
		switch (stage) {
			case 'hashing':
				return m.workspace_publish_stage_hashing();
			case 'preparing':
				return m.workspace_publish_stage_preparing();
			case 'uploading':
				return m.workspace_publish_stage_uploading();
			case 'verifying':
				return m.workspace_publish_stage_verifying();
			default:
				return '';
		}
	});

	function clearMessages() {
		notice = '';
		error = '';
		tooLargeMessage = '';
	}

	async function handleResult(result: PublishArtifactResult) {
		if (result.status === 'published') {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'artifacts'] }),
				queryClient.invalidateQueries({ queryKey: ['revisions', projectId] })
			]);
			notice = m.workspace_publish_success();
			return;
		}
		if (result.status === 'too_large') {
			tooLargeMessage = m.workspace_publish_too_large({
				limit: formatDatasetSize(result.maxBytes)
			});
			return;
		}
		if (result.status === 'quota_exceeded') {
			error = m.workspace_publish_quota_exceeded();
			return;
		}
		if (result.status === 'license_required') {
			error = m.workspace_publish_needs_license();
			return;
		}
		if (result.status === 'halted') {
			error = m.workspace_publish_halted();
			return;
		}
		if (result.status === 'taken_down') {
			error = m.workspace_publish_taken_down();
			return;
		}
		error = m.workspace_publish_error();
	}

	async function runPublish(
		file: Blob,
		path: string,
		kind: ArtifactKind,
		declaredMime: string | null,
		commitSummary: string
	) {
		clearMessages();
		if (projectHalted) {
			error = m.workspace_publish_halted();
			return;
		}
		if (!isProjectLicense(license)) {
			error = m.workspace_publish_needs_license();
			return;
		}
		busy = true;
		stage = null;
		try {
			const result = await publishArtifactFile({
				projectId,
				file,
				path,
				kind,
				declaredMime,
				license,
				languageCode,
				commitSummary,
				webUploadMaxBytes: status.web_upload_max_bytes,
				onStage: (next) => {
					stage = next;
				}
			});
			await handleResult(result);
		} catch (caught) {
			console.error(caught);
			error = m.workspace_publish_error();
		} finally {
			busy = false;
			stage = null;
		}
	}

	async function publishManuscript() {
		clearMessages();
		if (manuscript.trim().length === 0) {
			error = m.workspace_publish_manuscript_empty();
			return;
		}
		const blob = new Blob([manuscript], { type: 'text/markdown;charset=utf-8' });
		await runPublish(
			blob,
			'manuscript/manuscript.md',
			'manuscript',
			'text/markdown',
			'Published manuscript snapshot'
		);
	}

	async function chooseUploadFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		const path = datasetPathForFilename(file.name, uploadKind);
		await runPublish(
			file,
			path,
			uploadKind,
			file.type || null,
			`Published ${artifactBasename(path)}`
		);
	}
</script>

<section class="mt-8 rounded-box border border-base-300 p-5" data-testid="workspace-publishing">
	<h2 class="font-display text-2xl">{m.workspace_publish_files_heading()}</h2>
	<p class="mt-2 text-sm opacity-80">{m.workspace_publish_files_help()}</p>

	{#if projectHalted}
		<p class="mt-3 text-sm text-secondary" role="status">{m.workspace_publish_halted()}</p>
	{:else}
		<div class="mt-4 flex flex-wrap items-end gap-4">
			<button
				class="btn btn-primary btn-sm"
				type="button"
				disabled={busy}
				data-testid="publish-manuscript-btn"
				onclick={() => void publishManuscript()}
			>
				{m.workspace_publish_manuscript()}
			</button>

			<label class="flex flex-col gap-1">
				<span class="text-sm font-semibold">{m.workspace_publish_dataset_kind()}</span>
				<select
					class="select-bordered select select-sm"
					disabled={busy}
					bind:value={uploadKind}
					data-testid="publish-file-kind"
				>
					<option value="dataset">{m.artifact_kind_dataset()}</option>
					<option value="supplement">{m.artifact_kind_supplement()}</option>
				</select>
			</label>

			<label class={['btn btn-outline btn-sm', { 'btn-disabled': busy }]}>
				{m.workspace_publish_dataset_upload()}
				<input
					class="sr-only"
					type="file"
					disabled={busy}
					data-testid="publish-file-input"
					onchange={(event) => void chooseUploadFile(event)}
				/>
			</label>
		</div>
	{/if}

	{#if busy && stageLabel}
		<p class="mt-3 text-sm" role="status" data-testid="publish-file-stage">{stageLabel}</p>
	{/if}
	{#if notice}
		<p class="mt-3 text-sm" role="status" data-testid="publish-file-notice">{notice}</p>
	{/if}
	{#if tooLargeMessage}
		<p class="mt-3 text-sm text-warning" role="alert" data-testid="upload-too-large">
			{tooLargeMessage}
		</p>
	{/if}
	{#if error}
		<p class="mt-3 text-sm text-error" role="alert" data-testid="publish-file-error">{error}</p>
	{/if}

	{#if currentArtifacts.length > 0}
		<ul class="mt-4 divide-y divide-base-300" data-testid="workspace-artifact-list">
			{#each currentArtifacts as artifact (artifact.id)}
				<li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
					<span>{artifactBasename(artifact.path)}</span>
					<div class="flex flex-wrap items-center gap-2 opacity-80">
						<span class="badge badge-outline badge-xs">{artifactKindLabel(artifact.kind)}</span>
						<span class="badge badge-ghost badge-xs">{licenseLabel(artifact.license)}</span>
						<span>{formatDatasetSize(artifact.size_bytes)}</span>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>
