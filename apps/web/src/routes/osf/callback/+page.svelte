<!-- apps/web/src/routes/osf/callback/+page.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { formatDatasetSize } from '@stoa/ui';
	import type { OsfImportedFile } from '@stoa/types';
	import {
		clearOsfIntent,
		exchangeOsfCode,
		loadOsfFiles,
		readOsfIntent,
		safeOsfNodeId,
		type OsfNodeChoice
	} from '#lib/osf.ts';
	import { linkOsfFiles, OsfNodeAlreadyLinkedError } from '#lib/projects.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	let ready = $state(false);
	let missing = $state(false);
	let projectId = $state('');
	let accessToken = $state('');
	let nodes = $state<OsfNodeChoice[]>([]);
	let chosen = $state('');
	let files = $state<OsfImportedFile[]>([]);
	let filesLoaded = $state(false);
	let notice = $state('');
	let error = $state('');
	let pending = $state(false);

	const chosenNodeId = $derived(safeOsfNodeId(chosen));

	onMount(() => {
		const intent = readOsfIntent();
		const code = page.url.searchParams.get('code');
		const state = page.url.searchParams.get('state');
		history.replaceState({}, '', `${location.pathname}${location.hash}`);
		if (!intent || !code || state !== intent.state) {
			missing = true;
			ready = true;
			return;
		}
		projectId = intent.projectId;
		void exchange(code);
	});

	async function exchange(code: string) {
		const result = await exchangeOsfCode(`${location.origin}/osf/callback`, code);
		if (!result.ok) {
			error = result.error === 'rate_limited' ? m.osf_rate_limited() : m.osf_error();
			ready = true;
			return;
		}
		accessToken = result.accessToken;
		nodes = result.nodes;
		chosen = result.nodes[0]?.id ?? '';
		files = [];
		filesLoaded = false;
		ready = true;
	}

	function handleNodeChange() {
		files = [];
		filesLoaded = false;
		notice = '';
		error = '';
	}

	async function loadFiles() {
		error = '';
		notice = '';
		pending = true;
		const result = await loadOsfFiles(accessToken, chosen);
		pending = false;
		if (!result.ok) {
			error = result.error === 'rate_limited' ? m.osf_rate_limited() : m.osf_error();
			return;
		}
		files = result.files;
		filesLoaded = true;
	}

	async function save() {
		error = '';
		notice = '';
		pending = true;
		try {
			await linkOsfFiles(projectId, chosen, files, m.osf_error());
			clearOsfIntent();
			accessToken = '';
			await queryClient.invalidateQueries({ queryKey: ['projects', projectId] });
			await queryClient.invalidateQueries({ queryKey: ['osf-files', projectId] });
			await queryClient.invalidateQueries({ queryKey: ['osf-files', projectId, 'count'] });
			notice = m.osf_imported();
		} catch (caught) {
			if (caught instanceof OsfNodeAlreadyLinkedError) {
				error = m.osf_already_linked();
			} else {
				console.error(caught instanceof Error ? caught.message : 'osf link failed');
				error = m.osf_error();
			}
		} finally {
			pending = false;
		}
	}
</script>

<section class="max-w-2xl" data-testid="osf-callback">
	<h1 class="font-display text-4xl">{m.osf_callback_title()}</h1>
	{#if !ready}
		<p class="mt-4" role="status">{m.loading()}</p>
	{:else if missing}
		<p class="mt-4" data-testid="osf-callback-missing">{m.osf_callback_missing()}</p>
	{:else}
		{#if nodes.length === 0}
			<p class="mt-4">{m.osf_files_empty()}</p>
		{:else}
			<label class="mt-6 flex flex-col gap-1">
				<span class="font-semibold">{m.osf_pick()}</span>
				<select
					class="select-bordered select"
					bind:value={chosen}
					onchange={handleNodeChange}
					data-testid="osf-node"
				>
					{#each nodes as node (node.id)}
						<option value={node.id}>{node.title}</option>
					{/each}
				</select>
			</label>
			<div class="mt-4 flex flex-wrap items-center gap-3">
				<button
					class="btn btn-outline"
					type="button"
					disabled={pending || chosen.length === 0}
					data-testid="osf-load-files"
					onclick={() => void loadFiles()}
				>
					{m.osf_files_heading()}
				</button>
				{#if chosenNodeId}
					<a
						class="link text-sm"
						href={`https://osf.io/${encodeURIComponent(chosenNodeId)}/`}
						target="_blank"
						rel="noopener noreferrer"
					>
						https://osf.io/{chosenNodeId}/
					</a>
				{/if}
			</div>
		{/if}

		{#if filesLoaded}
			{#if files.length > 0}
				<ul
					class="mt-4 divide-y rounded-box border border-base-300 bg-base-100"
					data-testid="osf-import-files"
				>
					{#each files as file (file.osf_file_id)}
						<li class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
							<span class="font-mono text-xs">{file.path || file.name}</span>
							{#if file.size_bytes != null}
								<span class="opacity-70">{formatDatasetSize(file.size_bytes)}</span>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-4 text-sm opacity-75">{m.osf_linked_no_files()}</p>
			{/if}
			<button
				class="btn mt-4 btn-primary"
				type="button"
				disabled={pending || chosen.length === 0}
				data-testid="osf-save"
				onclick={() => void save()}
			>
				{m.osf_link()}
			</button>
		{/if}

		{#if notice}
			<p class="mt-3" role="status" data-testid="osf-imported">{notice}</p>
			<a class="btn mt-3 btn-outline" href={resolve('/workspace/[id]', { id: projectId })}>
				{m.project_workspace_link()}
			</a>
		{/if}
		{#if error}<p class="mt-3 text-error" role="alert">{error}</p>{/if}
	{/if}
</section>
