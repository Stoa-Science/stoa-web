<!-- apps/web/src/lib/porch/ReportModal.svelte -->
<script lang="ts">
	import type { ReportCategory } from '@stoa/types';
	import { reportCategoryLabel } from '#lib/labels.ts';
	import { REPORT_MAX_LENGTH, REPORT_MIN_LENGTH, submitContentReport } from '#lib/moderation.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		open: boolean;
		projectId: string;
		artifactId?: string | null;
		targetLabel: string;
		onclose: () => void;
	}

	let { open, projectId, artifactId = null, targetLabel, onclose }: Props = $props();

	const categories: readonly ReportCategory[] = [
		'copyright',
		'privacy',
		'safety',
		'spam',
		'misconduct',
		'other'
	];

	let category = $state<ReportCategory>('copyright');
	let body = $state('');
	let busy = $state(false);
	let notice = $state('');
	let error = $state('');

	function resetAndClose() {
		category = 'copyright';
		body = '';
		notice = '';
		error = '';
		busy = false;
		onclose();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		notice = '';
		error = '';
		if (body.trim().length < REPORT_MIN_LENGTH) {
			error = m.report_too_short();
			return;
		}
		busy = true;
		try {
			const result = await submitContentReport({
				project_id: projectId,
				artifact_id: artifactId,
				category,
				body
			});
			if (result.status === 'submitted') {
				notice = m.report_submitted();
				body = '';
				return;
			}
			if (result.status === 'too_short') {
				error = m.report_too_short();
				return;
			}
			if (result.status === 'duplicate') {
				error = m.report_duplicate();
				return;
			}
			if (result.status === 'rate_limited') {
				error = m.report_rate_limited();
				return;
			}
			if (result.status === 'not_set_up') {
				error = m.report_disabled();
				return;
			}
			error = m.report_error();
		} catch (caught) {
			console.error(caught);
			error = m.report_error();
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
		aria-labelledby="report-modal-heading"
		data-testid="report-modal"
	>
		<div class="modal-box max-w-lg">
			<h2 id="report-modal-heading" class="font-display text-2xl">{m.report_modal_title()}</h2>
			<p class="mt-2 rounded-box bg-base-200 p-3 text-sm" data-testid="report-staging-notice">
				{m.report_staging_notice()}
			</p>
			<p class="mt-3 text-sm">
				<span class="font-semibold">{m.report_target_label()}:</span>
				{targetLabel}
			</p>

			<form class="mt-4 flex flex-col gap-4" onsubmit={(event) => void submit(event)}>
				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.report_category_label()}</span>
					<select
						class="select-bordered select"
						bind:value={category}
						disabled={busy}
						data-testid="report-category"
					>
						{#each categories as item (item)}
							<option value={item}>{reportCategoryLabel(item)}</option>
						{/each}
					</select>
				</label>

				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.report_body_label()}</span>
					<textarea
						class="textarea-bordered textarea min-h-28"
						minlength={REPORT_MIN_LENGTH}
						maxlength={REPORT_MAX_LENGTH}
						required
						disabled={busy}
						bind:value={body}
						data-testid="report-body"></textarea>
					<span class="text-sm opacity-70">{m.report_body_help()}</span>
				</label>

				{#if notice}
					<p class="text-sm text-success" role="status" data-testid="report-notice">{notice}</p>
				{/if}
				{#if error}
					<p class="text-sm text-error" role="alert" data-testid="report-error">{error}</p>
				{/if}

				<div class="modal-action mt-2">
					<button
						class="btn btn-ghost"
						type="button"
						data-testid="report-cancel"
						onclick={resetAndClose}
					>
						{m.report_cancel()}
					</button>
					<button class="btn btn-primary" type="submit" disabled={busy} data-testid="report-submit">
						{m.report_submit()}
					</button>
				</div>
			</form>
		</div>
		<button
			class="modal-backdrop"
			type="button"
			aria-label={m.report_cancel()}
			onclick={resetAndClose}
		></button>
	</div>
{/if}
