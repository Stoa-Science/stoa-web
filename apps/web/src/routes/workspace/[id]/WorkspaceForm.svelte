<!-- apps/web/src/routes/workspace/[id]/WorkspaceForm.svelte -->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { formatDatasetSize, ManuscriptEditor } from '@stoa/ui';
	import { isProjectLicense, type ProjectLicense, type ProjectWithOwner } from '@stoa/types';
	import { readManuscript, writeManuscript } from '#lib/cache.ts';
	import { createQuery } from '@tanstack/svelte-query';
	import { DEFAULT_LANGUAGE_CODE, LANGUAGE_OPTIONS } from '#lib/languages.ts';
	import TaxonomyFields from '#lib/taxonomy/TaxonomyFields.svelte';
	import { fieldRequiresSubfield } from '#lib/taxonomy.ts';
	import { renderManuscript } from '#lib/manuscript.ts';
	import OsfImport from '#lib/porch/OsfImport.svelte';
	import { listTaxonomy, updateProject } from '#lib/projects.ts';
	import { readPublishingStatus } from '#lib/publishing.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';
	import WorkspaceCoAuthors from './WorkspaceCoAuthors.svelte';
	import WorkspacePublishing from './WorkspacePublishing.svelte';
	import WorkspaceTranslations from './WorkspaceTranslations.svelte';

	interface Props {
		project: ProjectWithOwner;
	}

	let { project }: Props = $props();

	let title = $state(untrack(() => project.title));
	let fieldId = $state(untrack(() => project.field_id));
	let subfieldId = $state(untrack(() => project.subfield_id ?? ''));
	let license = $state<ProjectLicense | ''>(untrack(() => project.license ?? ''));
	let languageCode = $state(untrack(() => project.language_code || DEFAULT_LANGUAGE_CODE));
	let plain = $state(untrack(() => project.plain_english_summary));
	let abstract = $state(untrack(() => project.technical_abstract));
	let manuscript = $state('');
	let datasets = $state<{ name: string; sizeLabel: string }[]>([]);
	let notice = $state('');
	let error = $state('');

	const blocks = $derived(renderManuscript(manuscript));
	const isPublishedLocked = $derived(project.published_at != null);
	const effectiveLicense = $derived<ProjectLicense | ''>(
		isPublishedLocked ? (project.license ?? license) : license
	);
	const effectiveLanguage = $derived(
		isPublishedLocked ? project.language_code || languageCode : languageCode
	);

	const taxonomyQuery = createQuery(() => ({
		queryKey: ['taxonomy'],
		staleTime: Infinity,
		queryFn: () => listTaxonomy(m.taxonomy_error())
	}));
	const publishingStatusQuery = createQuery(() => ({
		queryKey: ['publishing-status'],
		staleTime: 30_000,
		queryFn: () => readPublishingStatus()
	}));

	onMount(() => {
		void readManuscript(project.id).then((value) => {
			manuscript = value;
		});
	});

	async function persist(status?: 'draft' | 'active') {
		error = '';
		notice = '';
		if (status === 'active' && (plain.trim() === '' || abstract.trim() === '')) {
			error = m.publish_needs_summary();
			return;
		}
		if (status === 'active' && !isProjectLicense(effectiveLicense)) {
			error = m.publish_needs_license();
			return;
		}
		if (!taxonomyQuery.data) {
			error = m.taxonomy_error();
			return;
		}
		const nodes = taxonomyQuery.data;
		if (!fieldId || (fieldRequiresSubfield(nodes, fieldId) && !subfieldId)) {
			error = m.field_subfield_required();
			return;
		}
		await updateProject(
			project.id,
			{
				title,
				field_id: fieldId,
				subfield_id: subfieldId || null,
				plain_english_summary: plain,
				technical_abstract: abstract,
				...(!isPublishedLocked
					? {
							license: isProjectLicense(license) ? license : null,
							language_code: languageCode
						}
					: {}),
				...(status ? { status } : {})
			},
			m.save_error()
		);
		await writeManuscript(project.id, manuscript);
		await queryClient.invalidateQueries({ queryKey: ['projects', project.id] });
		notice = status === 'active' ? m.publish_done() : m.project_saved();
	}

	function attach(file: File) {
		datasets = [
			...datasets.filter((item) => item.name !== file.name),
			{ name: file.name, sizeLabel: formatDatasetSize(file.size) }
		];
	}
</script>

<form
	class="mt-6 grid gap-4"
	onsubmit={(event) => {
		event.preventDefault();
		void persist().catch((caught) => {
			console.error(caught);
			error = m.save_error();
		});
	}}
>
	<label class="flex flex-col gap-1">
		<span class="font-semibold">{m.field_title()}</span>
		<input class="input-bordered input" required bind:value={title} data-testid="workspace-title" />
	</label>
	{#if taxonomyQuery.isError}
		<p class="text-error" role="alert">{m.taxonomy_error()}</p>
	{/if}
	<TaxonomyFields nodes={taxonomyQuery.data ?? []} bind:fieldId bind:subfieldId />
	<div class="grid gap-4 sm:grid-cols-2">
		<label class="flex flex-col gap-1">
			<span class="font-semibold">{m.field_license()}</span>
			<select
				class="select-bordered select"
				disabled={isPublishedLocked}
				bind:value={license}
				data-testid="workspace-license"
			>
				<option value="">{m.field_license_choose()}</option>
				<option value="cc-by-4.0">{m.license_cc_by_4_option()}</option>
				<option value="cc0-1.0">{m.license_cc0_1_option()}</option>
			</select>
			{#if !isPublishedLocked}
				<span class="text-sm opacity-70">{m.field_license_help()}</span>
			{/if}
		</label>
		<label class="flex flex-col gap-1">
			<span class="font-semibold">{m.field_language()}</span>
			<select
				class="select-bordered select"
				disabled={isPublishedLocked}
				bind:value={languageCode}
				data-testid="workspace-language"
			>
				{#each LANGUAGE_OPTIONS as option (option.code)}
					<option value={option.code}>{option.label}</option>
				{/each}
			</select>
			{#if !isPublishedLocked}
				<span class="text-sm opacity-70">{m.field_language_help()}</span>
			{/if}
		</label>
	</div>
	{#if isPublishedLocked}
		<p class="text-sm opacity-70" data-testid="license-locked-note">{m.field_license_locked()}</p>
	{/if}
	<label class="flex flex-col gap-1">
		<span class="font-semibold">{m.field_plain()}</span>
		<textarea class="textarea-bordered textarea" bind:value={plain} data-testid="workspace-plain"
		></textarea>
	</label>
	<label class="flex flex-col gap-1">
		<span class="font-semibold">{m.field_abstract()}</span>
		<textarea
			class="textarea-bordered textarea"
			bind:value={abstract}
			data-testid="workspace-abstract"></textarea>
	</label>
	<div class="flex flex-wrap gap-3">
		<button class="btn btn-outline" type="submit" data-testid="workspace-save">
			{m.action_save_draft()}
		</button>
		<button
			class="btn btn-primary"
			type="button"
			data-testid="workspace-publish"
			onclick={() =>
				void persist('active').catch((caught) => {
					console.error(caught);
					error = m.save_error();
				})}
		>
			{m.action_publish()}
		</button>
	</div>
	{#if notice}<p role="status" data-testid="workspace-notice">{notice}</p>{/if}
	{#if error}<p class="text-error" role="alert" data-testid="form-error">{error}</p>{/if}
</form>

<div class="mt-8">
	<ManuscriptEditor
		value={manuscript}
		{blocks}
		editorLabel={m.editor_label()}
		previewLabel={m.preview_label()}
		datasetLabel={m.dataset_label()}
		datasetHelp={m.dataset_help()}
		attachLabel={m.action_attach()}
		{datasets}
		onchange={(value) => (manuscript = value)}
		onattach={attach}
	/>
</div>

{#if publishingStatusQuery.data?.enabled}
	<WorkspacePublishing
		projectId={project.id}
		projectHalted={project.status === 'halted'}
		license={effectiveLicense}
		languageCode={effectiveLanguage}
		{manuscript}
		status={publishingStatusQuery.data}
	/>
{/if}

<WorkspaceTranslations
	projectId={project.id}
	sourceLanguage={effectiveLanguage}
	sourceSummary={plain}
	projectHalted={project.status === 'halted'}
/>

<WorkspaceCoAuthors
	projectId={project.id}
	ownerId={project.owner_id}
	projectHalted={project.status === 'halted'}
/>

<OsfImport projectId={project.id} osfNodeId={project.osf_node_id} />
