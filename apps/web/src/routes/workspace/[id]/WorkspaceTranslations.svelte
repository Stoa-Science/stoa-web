<!-- apps/web/src/routes/workspace/[id]/WorkspaceTranslations.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import type { ProjectSummaryTranslation } from '@stoa/types';
	import { SUPPORTED_UI_LOCALES } from '#lib/i18n.ts';
	import { DEFAULT_LANGUAGE_CODE, languageLabel, normalizeLanguageCode } from '#lib/languages.ts';
	import { queryClient } from '#lib/query.ts';
	import {
		computeSummarySha256,
		deleteProjectSummaryTranslation,
		listProjectSummaryTranslations,
		requestMachineSummaryTranslation,
		saveProjectSummaryTranslation,
		SUMMARY_PROVIDER_MAX_LENGTH,
		SUMMARY_TRANSLATION_MAX_LENGTH
	} from '#lib/translations.ts';
	import * as m from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';

	interface Props {
		projectId: string;
		sourceLanguage: string;
		sourceSummary: string;
		projectHalted: boolean;
	}

	let { projectId, sourceLanguage, sourceSummary, projectHalted }: Props = $props();

	const activeLocale = $derived(getLocale());
	const normalizedSourceLanguage = $derived(
		normalizeLanguageCode(sourceLanguage) ?? DEFAULT_LANGUAGE_CODE
	);
	const targetOptions = $derived(
		SUPPORTED_UI_LOCALES.filter((option) => option.code !== normalizedSourceLanguage)
	);

	let targetLanguage = $state('es');
	let translatedText = $state('');
	let isMachineTranslated = $state(true);
	let providerLabel = $state('');
	let busy = $state(false);
	let generating = $state(false);
	let notice = $state('');
	let error = $state('');
	let currentSha256 = $state<string | null>(null);

	const translationsQuery = createQuery(() => ({
		queryKey: ['projects', projectId, 'summary-translations'],
		enabled: projectId.length > 0,
		queryFn: () => listProjectSummaryTranslations(projectId)
	}));

	$effect(() => {
		const validCodes = targetOptions.map((item) => item.code);
		if (validCodes.length > 0 && !validCodes.includes(targetLanguage as 'en' | 'es' | 'fr')) {
			targetLanguage = validCodes[0];
		}
	});

	$effect(() => {
		const raw = sourceSummary;
		let cancelled = false;
		void computeSummarySha256(raw).then((hash) => {
			if (!cancelled) currentSha256 = hash;
		});
		return () => {
			cancelled = true;
		};
	});

	function loadIntoEditor(item: ProjectSummaryTranslation) {
		targetLanguage = item.target_language;
		translatedText = item.translated_summary;
		isMachineTranslated = item.is_machine_translated;
		providerLabel = item.provider_label ?? '';
		notice = '';
		error = '';
	}

	async function saveTranslation(event: SubmitEvent) {
		event.preventDefault();
		notice = '';
		error = '';
		if (projectHalted) {
			error = m.workspace_translations_halted();
			return;
		}
		if (!sourceSummary.trim()) {
			error = m.workspace_translations_needs_summary();
			return;
		}
		busy = true;
		try {
			const status = await saveProjectSummaryTranslation({
				projectId,
				targetLanguage,
				sourceSummary,
				translatedSummary: translatedText,
				isMachineTranslated,
				providerLabel
			});
			if (status === 'saved') {
				notice = m.workspace_translations_saved();
				await queryClient.invalidateQueries({
					queryKey: ['projects', projectId, 'summary-translations']
				});
				return;
			}
			error =
				status === 'empty_summary'
					? m.workspace_translations_needs_summary()
					: m.workspace_translations_error();
		} finally {
			busy = false;
		}
	}

	async function generateTranslation() {
		notice = '';
		error = '';
		if (projectHalted) {
			error = m.workspace_translations_halted();
			return;
		}
		if (!sourceSummary.trim()) {
			error = m.workspace_translations_needs_summary();
			return;
		}
		generating = true;
		try {
			const result = await requestMachineSummaryTranslation(projectId, targetLanguage);
			if (result.status === 'generated') {
				loadIntoEditor(result.translation);
				notice = m.workspace_translations_generated();
				await queryClient.invalidateQueries({
					queryKey: ['projects', projectId, 'summary-translations']
				});
				return;
			}
			if (result.status === 'not_configured') {
				error = m.workspace_translations_not_configured();
				return;
			}
			if (result.status === 'empty_summary') {
				error = m.workspace_translations_needs_summary();
				return;
			}
			if (result.status === 'halted') {
				error = m.workspace_translations_halted();
				return;
			}
			error = m.workspace_translations_error();
		} finally {
			generating = false;
		}
	}

	async function removeTranslation(id: string) {
		notice = '';
		error = '';
		busy = true;
		try {
			const status = await deleteProjectSummaryTranslation(id);
			if (status === 'deleted') {
				notice = m.workspace_translations_deleted();
				await queryClient.invalidateQueries({
					queryKey: ['projects', projectId, 'summary-translations']
				});
				return;
			}
			error = m.workspace_translations_error();
		} finally {
			busy = false;
		}
	}
</script>

<section
	class="mt-8 rounded-box border border-base-300 bg-base-200/50 p-5"
	data-testid="workspace-translations"
>
	<h2 class="font-display text-2xl">{m.workspace_translations_heading()}</h2>
	<p class="mt-1 text-sm opacity-75">{m.workspace_translations_lead()}</p>

	{#if projectHalted}
		<p class="mt-3 text-sm text-warning" role="status">{m.workspace_translations_halted()}</p>
	{:else}
		<form class="mt-4 grid gap-3" onsubmit={saveTranslation}>
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="flex flex-col gap-1">
					<span class="text-sm font-semibold">{m.workspace_translations_language_label()}</span>
					<select
						class="select-bordered select select-sm"
						bind:value={targetLanguage}
						disabled={busy || generating}
						data-testid="translation-target-language"
					>
						{#each targetOptions as option (option.code)}
							<option value={option.code}>
								{option.nativeLabel} ({languageLabel(option.code, activeLocale)})
							</option>
						{/each}
					</select>
				</label>
				<label class="flex flex-col gap-1">
					<span class="text-sm font-semibold">{m.workspace_translations_provider_label()}</span>
					<input
						class="input-bordered input input-sm"
						maxlength={SUMMARY_PROVIDER_MAX_LENGTH}
						placeholder={m.workspace_translations_provider_placeholder()}
						bind:value={providerLabel}
						disabled={busy || generating}
						data-testid="translation-provider"
					/>
				</label>
			</div>

			<label class="flex flex-col gap-1">
				<span class="text-sm font-semibold">{m.workspace_translations_text_label()}</span>
				<textarea
					class="textarea-bordered textarea min-h-24"
					maxlength={SUMMARY_TRANSLATION_MAX_LENGTH}
					placeholder={m.workspace_translations_text_placeholder()}
					bind:value={translatedText}
					disabled={busy || generating}
					data-testid="translation-body"></textarea>
			</label>

			<label class="flex cursor-pointer items-center gap-2 text-sm">
				<input
					type="checkbox"
					class="checkbox checkbox-sm"
					bind:checked={isMachineTranslated}
					disabled={busy || generating}
					data-testid="translation-machine-checkbox"
				/>
				<span>{m.workspace_translations_machine_label()}</span>
			</label>

			<div class="flex flex-wrap gap-2">
				<button
					type="submit"
					class="btn btn-primary btn-sm"
					disabled={busy || generating || translatedText.trim().length === 0}
					data-testid="translation-save-btn"
				>
					{m.workspace_translations_save()}
				</button>
				<button
					type="button"
					class="btn btn-outline btn-sm"
					disabled={busy || generating || !sourceSummary.trim()}
					data-testid="translation-generate-btn"
					onclick={() => void generateTranslation()}
				>
					{generating ? m.loading() : m.workspace_translations_generate()}
				</button>
			</div>
		</form>
	{/if}

	{#if notice}
		<p class="mt-3 text-sm text-success" role="status" data-testid="translation-notice">
			{notice}
		</p>
	{/if}
	{#if error}
		<p class="mt-3 text-sm text-error" role="alert" data-testid="translation-error">{error}</p>
	{/if}

	{#if (translationsQuery.data ?? []).length === 0}
		<p class="mt-4 text-sm opacity-70" data-testid="translation-empty">
			{m.workspace_translations_empty()}
		</p>
	{:else}
		<ul class="mt-4 divide-y rounded-box border border-base-300 bg-base-100">
			{#each translationsQuery.data ?? [] as item (item.id)}
				{const stale = $derived(
					currentSha256 != null && item.source_sha256.toLowerCase() !== currentSha256.toLowerCase()
				)}
				<li class="flex flex-col gap-2 px-4 py-3" data-testid="translation-item">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-semibold">
								{languageLabel(item.target_language, activeLocale)}
							</span>
							<span class="badge badge-outline badge-xs">
								{item.is_machine_translated
									? m.summary_machine_badge()
									: m.summary_translated_badge()}
							</span>
							<span class="badge badge-xs {stale ? 'badge-warning' : 'badge-ghost'}">
								{stale
									? m.workspace_translations_stale_badge()
									: m.workspace_translations_current_badge()}
							</span>
						</div>
						{#if !projectHalted}
							<div class="flex gap-2">
								<button
									type="button"
									class="btn btn-ghost btn-xs"
									disabled={busy || generating}
									onclick={() => loadIntoEditor(item)}
								>
									{m.workspace_translations_edit()}
								</button>
								<button
									type="button"
									class="btn btn-ghost text-error btn-xs"
									disabled={busy || generating}
									onclick={() => void removeTranslation(item.id)}
								>
									{m.workspace_translations_delete()}
								</button>
							</div>
						{/if}
					</div>
					<p class="text-sm whitespace-pre-wrap opacity-85">{item.translated_summary}</p>
				</li>
			{/each}
		</ul>
	{/if}
</section>
