<!-- apps/web/src/lib/porch/OsfImport.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { formatDatasetSize } from '@stoa/ui';
	import { isSafeHttpUrl, type OsfImportedFile } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import {
		fetchPublicOsfNode,
		safeOsfNodeId,
		saveOsfIntent,
		startOsfImport,
		type OsfNodeChoice,
		type PublicOsfLookupError
	} from '#lib/osf.ts';
	import {
		linkOsfFiles,
		listOsfFiles,
		OsfNodeAlreadyLinkedError,
		unlinkOsfProject
	} from '#lib/projects.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		osfNodeId?: string | null;
	}

	let { projectId, osfNodeId = null }: Props = $props();

	let publicInput = $state('');
	let preview = $state<{ node: OsfNodeChoice; files: OsfImportedFile[] } | null>(null);
	let notice = $state('');
	let error = $state('');
	let pending = $state(false);

	const filesQuery = createQuery(() => ({
		queryKey: ['osf-files', projectId],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => listOsfFiles(projectId, m.osf_error())
	}));

	const files = $derived(filesQuery.data ?? []);
	const linkedNodeId = $derived(safeOsfNodeId(osfNodeId));
	const previewNodeId = $derived(safeOsfNodeId(preview?.node.id));

	function mapLookupError(code: PublicOsfLookupError): string {
		switch (code) {
			case 'invalid_node':
				return m.osf_invalid_node();
			case 'not_found':
				return m.osf_not_found();
			case 'private_node':
				return m.osf_private_node();
			case 'rate_limited':
				return m.osf_rate_limited();
			default:
				return m.osf_error();
		}
	}

	async function invalidateOsfQueries() {
		await queryClient.invalidateQueries({ queryKey: ['projects', projectId] });
		await queryClient.invalidateQueries({ queryKey: ['osf-files', projectId] });
		await queryClient.invalidateQueries({ queryKey: ['osf-files', projectId, 'count'] });
	}

	async function lookupPublic() {
		error = '';
		notice = '';
		preview = null;
		pending = true;
		try {
			const result = await fetchPublicOsfNode(publicInput);
			if (!result.ok) {
				error = mapLookupError(result.error);
				return;
			}
			preview = { node: result.node, files: result.files };
		} catch (caught) {
			console.error(caught instanceof Error ? caught.message : 'osf public lookup failed');
			error = m.osf_error();
		} finally {
			pending = false;
		}
	}

	async function linkPreview() {
		if (!preview) return;
		error = '';
		notice = '';
		pending = true;
		try {
			await linkOsfFiles(projectId, preview.node.id, preview.files, m.osf_error());
			await invalidateOsfQueries();
			preview = null;
			publicInput = '';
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

	async function resync() {
		if (!osfNodeId) return;
		error = '';
		notice = '';
		pending = true;
		try {
			const result = await fetchPublicOsfNode(osfNodeId);
			if (!result.ok) {
				error =
					result.error === 'private_node' ? m.osf_resync_private() : mapLookupError(result.error);
				return;
			}
			await linkOsfFiles(projectId, result.node.id, result.files, m.osf_error());
			await invalidateOsfQueries();
			notice = m.osf_resynced();
		} catch (caught) {
			if (caught instanceof OsfNodeAlreadyLinkedError) {
				error = m.osf_already_linked();
			} else {
				console.error(caught instanceof Error ? caught.message : 'osf resync failed');
				error = m.osf_error();
			}
		} finally {
			pending = false;
		}
	}

	async function unlink() {
		if (!osfNodeId) return;
		error = '';
		notice = '';
		pending = true;
		try {
			await unlinkOsfProject(projectId, m.osf_error());
			await invalidateOsfQueries();
			preview = null;
			notice = m.osf_unlinked();
		} catch (caught) {
			console.error(caught instanceof Error ? caught.message : 'osf unlink failed');
			error = m.osf_error();
		} finally {
			pending = false;
		}
	}

	async function start() {
		error = '';
		notice = '';
		pending = true;
		const state = crypto.randomUUID();
		saveOsfIntent({ state, projectId });
		try {
			const result = await startOsfImport(`${location.origin}/osf/callback`, state);
			if (!result.ok || !isSafeHttpUrl(result.authorizeUrl)) {
				error =
					!result.ok && result.error === 'osf_not_configured' ? m.osf_unavailable() : m.osf_error();
				pending = false;
				return;
			}
			location.href = result.authorizeUrl;
		} catch (caught) {
			console.error(caught instanceof Error ? caught.message : 'osf oauth start failed');
			error = m.osf_error();
			pending = false;
		}
	}
</script>

<section
	class="mt-8 rounded-box border border-base-300 bg-base-100 p-5"
	data-testid="osf-import-panel"
>
	<h2 class="font-display text-2xl">{m.osf_files_heading()}</h2>
	<p class="mt-1 text-sm opacity-75">{m.osf_panel_help()}</p>

	{#if osfNodeId}
		<div
			class="mt-4 rounded-box border border-base-300 bg-base-200 p-4"
			data-testid="osf-linked-status"
		>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="text-sm">
					<span class="font-semibold">{m.osf_linked_node_label()}</span>
					{#if linkedNodeId}
						<a
							class="ml-1 link font-mono"
							href={`https://osf.io/${encodeURIComponent(linkedNodeId)}/`}
							target="_blank"
							rel="noopener noreferrer"
							data-testid="osf-node-link"
						>
							https://osf.io/{linkedNodeId}/
						</a>
					{:else}
						<span class="ml-1 font-mono">{osfNodeId}</span>
					{/if}
				</div>
				<div class="flex flex-wrap gap-2">
					<button
						class="btn btn-outline btn-sm"
						type="button"
						disabled={pending}
						data-testid="osf-resync"
						onclick={() => void resync()}
					>
						{m.osf_resync()}
					</button>
					<button
						class="btn btn-ghost btn-sm"
						type="button"
						disabled={pending}
						data-testid="osf-unlink"
						onclick={() => void unlink()}
					>
						{m.osf_unlink()}
					</button>
				</div>
			</div>

			{#if files.length > 0}
				<ul
					class="mt-3 divide-y rounded-box border border-base-300 bg-base-100"
					data-testid="osf-file-list"
				>
					{#each files as file (file.id)}
						<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
							<span class="font-mono text-xs">{file.path || file.name}</span>
							{#if file.size_bytes != null}
								<span class="text-xs opacity-70">{formatDatasetSize(file.size_bytes)}</span>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-3 text-sm opacity-75">{m.osf_linked_no_files()}</p>
			{/if}
		</div>
	{:else if files.length > 0}
		<ul class="mt-3 space-y-2" data-testid="osf-file-list">
			{#each files as file (file.id)}
				<li>{file.name}</li>
			{/each}
		</ul>
	{/if}

	<form
		class="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"
		data-testid="osf-public-form"
		onsubmit={(event) => {
			event.preventDefault();
			void lookupPublic();
		}}
	>
		<label class="flex flex-1 flex-col gap-1">
			<span class="text-sm font-semibold">{m.osf_public_label()}</span>
			<input
				class="input-bordered input"
				type="text"
				placeholder={m.osf_public_placeholder()}
				bind:value={publicInput}
				disabled={pending}
				data-testid="osf-public-input"
			/>
		</label>
		<button
			class="btn btn-outline"
			type="submit"
			disabled={pending || publicInput.trim().length === 0}
			data-testid="osf-public-lookup"
		>
			{m.osf_public_lookup()}
		</button>
	</form>

	{#if preview}
		<div
			class="mt-4 rounded-box border border-primary/30 bg-base-200 p-4"
			data-testid="osf-public-preview"
		>
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h3 class="font-semibold">{preview.node.title}</h3>
				{#if previewNodeId}
					<a
						class="link font-mono text-xs"
						href={`https://osf.io/${encodeURIComponent(previewNodeId)}/`}
						target="_blank"
						rel="noopener noreferrer"
					>
						https://osf.io/{previewNodeId}/
					</a>
				{/if}
			</div>
			{#if preview.files.length > 0}
				<p class="mt-2 text-xs opacity-75">
					{m.osf_linked()}
					{preview.files.length}
				</p>
				<ul
					class="mt-2 max-h-48 divide-y overflow-y-auto rounded-box border border-base-300 bg-base-100"
				>
					{#each preview.files.slice(0, 20) as file (file.osf_file_id)}
						<li class="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs">
							<span class="font-mono">{file.path || file.name}</span>
							{#if file.size_bytes != null}
								<span class="opacity-70">{formatDatasetSize(file.size_bytes)}</span>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-2 text-sm opacity-75">{m.osf_linked_no_files()}</p>
			{/if}
			<div class="mt-3 flex flex-wrap gap-2">
				<button
					class="btn btn-primary btn-sm"
					type="button"
					disabled={pending}
					data-testid="osf-public-link"
					onclick={() => void linkPreview()}
				>
					{m.osf_link()}
				</button>
				<button
					class="btn btn-ghost btn-sm"
					type="button"
					disabled={pending}
					onclick={() => (preview = null)}
				>
					{m.report_cancel()}
				</button>
			</div>
		</div>
	{/if}

	<div class="mt-5 border-t border-base-300 pt-4">
		<p class="text-sm opacity-75">{m.osf_oauth_help()}</p>
		<button
			class="btn mt-3 btn-outline"
			type="button"
			disabled={pending}
			data-testid="osf-import"
			onclick={() => void start()}
		>
			{m.osf_import()}
		</button>
	</div>

	{#if notice}
		<p class="mt-3 text-sm" role="status" data-testid="osf-notice">{notice}</p>
	{/if}
	{#if error}
		<p
			class="mt-2 text-sm text-error"
			role="status"
			data-testid={error === m.osf_unavailable() ? 'osf-unavailable' : 'osf-error'}
		>
			{error}
		</p>
	{/if}
</section>
