<!-- apps/web/src/routes/projects/new/+page.svelte -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { createQuery } from '@tanstack/svelte-query';
	import type { ProjectLicense } from '@stoa/types';
	import { DEFAULT_LANGUAGE_CODE, LANGUAGE_OPTIONS } from '#lib/languages.ts';
	import TaxonomyFields from '#lib/taxonomy/TaxonomyFields.svelte';
	import { fieldRequiresSubfield } from '#lib/taxonomy.ts';
	import { createDraft, listTaxonomy } from '#lib/projects.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import * as m from '#lib/paraglide/messages.js';

	let title = $state('');
	let fieldId = $state('');
	let subfieldId = $state('');
	let license = $state<ProjectLicense | ''>('');
	let languageCode = $state(DEFAULT_LANGUAGE_CODE);
	let plain = $state('');
	let abstract = $state('');
	let error = $state('');
	let pending = $state(false);

	const taxonomyQuery = createQuery(() => ({
		queryKey: ['taxonomy'],
		enabled: auth.configured,
		staleTime: Infinity,
		queryFn: () => listTaxonomy(m.taxonomy_error())
	}));

	async function save(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		if (!taxonomyQuery.data) {
			error = m.taxonomy_error();
			return;
		}
		const nodes = taxonomyQuery.data;
		if (!fieldId || (fieldRequiresSubfield(nodes, fieldId) && !subfieldId)) {
			error = m.field_subfield_required();
			return;
		}
		pending = true;
		try {
			const id = await createDraft(
				{
					title,
					field_id: fieldId,
					subfield_id: subfieldId || null,
					license: license || null,
					language_code: languageCode,
					plain_english_summary: plain,
					technical_abstract: abstract
				},
				m.save_error()
			);
			await goto(resolve('/p/[id]', { id }));
		} catch (caught) {
			console.error(caught);
			error = m.save_error();
			pending = false;
		}
	}
</script>

<section class="max-w-2xl" data-testid="project-new">
	<h1 class="font-display text-4xl">{m.project_new_title()}</h1>
	{#if auth.ready && !auth.session}
		<p class="mt-4">{m.dashboard_need_sign_in()}</p>
		<a class="btn mt-4 btn-primary" href={resolve('/sign-in')}>{m.nav_sign_in()}</a>
	{:else}
		<form class="mt-8 flex flex-col gap-4" onsubmit={save}>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.field_title()}</span>
				<input
					class="input-bordered input"
					required
					minlength="3"
					bind:value={title}
					data-testid="project-title"
				/>
			</label>
			{#if taxonomyQuery.isError}
				<p class="text-error" role="alert">{m.taxonomy_error()}</p>
			{/if}
			<TaxonomyFields nodes={taxonomyQuery.data ?? []} bind:fieldId bind:subfieldId />
			<div class="grid gap-4 sm:grid-cols-2">
				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.field_license()}</span>
					<select class="select-bordered select" bind:value={license} data-testid="project-license">
						<option value="">{m.field_license_choose()}</option>
						<option value="cc-by-4.0">{m.license_cc_by_4_option()}</option>
						<option value="cc0-1.0">{m.license_cc0_1_option()}</option>
					</select>
					<span class="text-sm opacity-70">{m.field_license_help()}</span>
				</label>
				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.field_language()}</span>
					<select
						class="select-bordered select"
						bind:value={languageCode}
						data-testid="project-language"
					>
						{#each LANGUAGE_OPTIONS as option (option.code)}
							<option value={option.code}>{option.label}</option>
						{/each}
					</select>
					<span class="text-sm opacity-70">{m.field_language_help()}</span>
				</label>
			</div>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.field_plain()}</span>
				<textarea
					class="textarea-bordered textarea min-h-28"
					bind:value={plain}
					data-testid="project-plain"></textarea>
				<span class="text-sm opacity-70">{m.field_plain_help()}</span>
			</label>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.field_abstract()}</span>
				<textarea
					class="textarea-bordered textarea min-h-28"
					bind:value={abstract}
					data-testid="project-abstract"></textarea>
				<span class="text-sm opacity-70">{m.field_abstract_help()}</span>
			</label>
			<button
				class="btn w-fit btn-primary"
				type="submit"
				disabled={pending}
				data-testid="project-save"
			>
				{m.action_save_draft()}
			</button>
			{#if error}<p class="text-error" role="alert" data-testid="form-error">{error}</p>{/if}
		</form>
	{/if}
</section>
