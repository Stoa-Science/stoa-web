<!-- apps/web/src/routes/p/[id]/ForkModal.svelte -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { ProjectLicense, ProjectWithOwner } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import { canAdoptOpenFoundation, forkProject } from '#lib/collaboration.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		open: boolean;
		project: ProjectWithOwner;
		initialAdopt?: boolean;
		onclose: () => void;
	}

	let { open, project, initialAdopt = false, onclose }: Props = $props();

	const eligibleForAdoption = $derived(canAdoptOpenFoundation(project, auth.profile));
	const isOpenFoundationUnadopted = $derived(
		project.status === 'open_foundation' && project.successor_project_id == null
	);
	const isOriginalLead = $derived(auth.profile != null && auth.profile.id === project.owner_id);
	const ccByLocked = $derived(project.license === 'cc-by-4.0');

	let title = $state('');
	let license = $state<ProjectLicense>('cc-by-4.0');
	let adoptFoundation = $state(false);
	let busy = $state(false);
	let error = $state('');

	$effect(() => {
		if (!open) return;
		const source = untrack(() => project);
		const wantAdopt = untrack(() => initialAdopt && eligibleForAdoption);
		title = wantAdopt ? `${source.title} (Continuation)` : `${source.title} (Derivative)`;
		license = source.license ?? 'cc-by-4.0';
		adoptFoundation = wantAdopt;
		error = '';
		busy = false;
	});

	function closeModal() {
		error = '';
		busy = false;
		onclose();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		busy = true;
		try {
			const result = await forkProject({
				sourceProjectId: project.id,
				title,
				license: ccByLocked ? 'cc-by-4.0' : license,
				adoptFoundation: eligibleForAdoption && adoptFoundation
			});
			if (result.status === 'created') {
				await Promise.all([
					queryClient.invalidateQueries({ queryKey: ['projects', project.id] }),
					queryClient.invalidateQueries({ queryKey: ['projects', project.id, 'derivatives'] }),
					queryClient.invalidateQueries({ queryKey: ['projects', 'mine'] })
				]);
				closeModal();
				await goto(resolve('/workspace/[id]', { id: result.projectId }));
				return;
			}
			switch (result.status) {
				case 'sign_in':
					error = m.fork_error_sign_in();
					break;
				case 'orcid_required':
					error = m.fork_error_orcid();
					break;
				case 'license_locked':
					error = m.fork_error_license();
					break;
				case 'already_adopted':
					error = m.fork_error_adopted();
					break;
				case 'self_adopt':
					error = m.fork_error_self();
					break;
				case 'not_forkable':
					error = m.fork_error_unavailable();
					break;
				default:
					error = m.fork_error_generic();
			}
		} catch (caught) {
			console.error(caught);
			error = m.fork_error_generic();
		} finally {
			busy = false;
		}
	}
</script>

{#if open}
	<div
		class="modal-open modal"
		role="dialog"
		aria-modal="true"
		aria-labelledby="fork-modal-heading"
		data-testid="fork-modal"
	>
		<div class="modal-box max-w-lg">
			<h2 id="fork-modal-heading" class="font-display text-2xl">
				{adoptFoundation ? m.fork_modal_adopt_title() : m.fork_modal_title()}
			</h2>
			<p class="mt-2 text-sm opacity-80">{m.fork_modal_lead()}</p>

			<form class="mt-4 flex flex-col gap-4" onsubmit={(event) => void submit(event)}>
				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.fork_title_label()}</span>
					<input
						class="input-bordered input"
						type="text"
						required
						maxlength="200"
						disabled={busy}
						bind:value={title}
						data-testid="fork-title-input"
					/>
				</label>

				<div class="flex flex-col gap-1">
					<span class="font-semibold">{m.fork_license_label()}</span>
					{#if ccByLocked}
						<p class="rounded-box bg-base-200 p-3 text-sm" data-testid="fork-license-locked">
							{m.fork_license_cc_by_locked()}
						</p>
					{:else}
						<select
							class="select-bordered select"
							disabled={busy}
							bind:value={license}
							data-testid="fork-license-select"
						>
							<option value="cc0-1.0">{m.license_cc0_1_option()}</option>
							<option value="cc-by-4.0">{m.license_cc_by_4_option()}</option>
						</select>
					{/if}
				</div>

				{#if isOpenFoundationUnadopted}
					{#if eligibleForAdoption}
						<label class="flex items-start gap-2">
							<input
								class="checkbox mt-1"
								type="checkbox"
								disabled={busy}
								bind:checked={adoptFoundation}
								data-testid="fork-adopt-checkbox"
							/>
							<span class="text-sm">{m.fork_adopt_checkbox()}</span>
						</label>
					{:else if isOriginalLead}
						<p class="rounded-box bg-base-200 p-3 text-sm" data-testid="fork-adopt-hint">
							{m.fork_adopt_self_hint()}
						</p>
					{:else}
						<p class="rounded-box bg-base-200 p-3 text-sm" data-testid="fork-adopt-hint">
							{m.fork_adopt_orcid_hint()}
							<a class="ml-1 link" href={resolve('/dashboard')}>{m.nav_dashboard()}</a>
						</p>
					{/if}
				{/if}

				{#if error}
					<p class="text-sm text-error" role="alert" data-testid="fork-error">{error}</p>
				{/if}

				<div class="modal-action mt-2">
					<button
						class="btn btn-ghost"
						type="button"
						data-testid="fork-cancel"
						onclick={closeModal}
					>
						{m.fork_cancel()}
					</button>
					<button class="btn btn-primary" type="submit" disabled={busy} data-testid="fork-submit">
						{adoptFoundation ? m.fork_adopt_submit() : m.fork_submit()}
					</button>
				</div>
			</form>
		</div>
		<button class="modal-backdrop" type="button" aria-label={m.fork_cancel()} onclick={closeModal}
		></button>
	</div>
{/if}
