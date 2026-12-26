<!-- apps/web/src/routes/explore/+page.svelte -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onDestroy } from 'svelte';
	import { createInfiniteQuery, createQuery } from '@tanstack/svelte-query';
	import { ProjectCard } from '@stoa/ui';
	import type { ListedProject } from '@stoa/types';
	import { readExploreCache, writeExploreCache } from '#lib/cache.ts';
	import { licenseLabel, statusLabel } from '#lib/labels.ts';
	import { LANGUAGE_OPTIONS, languageLabel } from '#lib/languages.ts';
	import { listTaxonomy, searchListedProjects } from '#lib/projects.ts';
	import {
		SEARCH_DEBOUNCE_MS,
		SEARCH_QUERY_MAX_LENGTH,
		createDebouncedInput,
		type SearchCursor
	} from '#lib/search.ts';
	import { fieldsOf, nodeBySlug, subfieldsOf, taxonomyLabel, taxonomyLine } from '#lib/taxonomy.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import * as m from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';

	const activeLocale = $derived(getLocale());
	const listedStatuses = ['active', 'paused', 'open_foundation', 'completed'] as const;

	let debouncedQuery = $state('');
	let fieldSlug = $state('');
	let subfieldSlug = $state('');
	let statusFilter = $state('');
	let languageFilter = $state('');

	const debouncer = createDebouncedInput(SEARCH_DEBOUNCE_MS, (value) => {
		debouncedQuery = value;
	});

	onDestroy(() => debouncer.cancel());

	const hasFilters = $derived(
		debouncedQuery !== '' ||
			fieldSlug !== '' ||
			subfieldSlug !== '' ||
			statusFilter !== '' ||
			languageFilter !== ''
	);

	const cacheQuery = createQuery(() => ({
		queryKey: ['projects', 'explore', 'cache'],
		queryFn: () => readExploreCache(),
		staleTime: Infinity
	}));

	const taxonomyQuery = createQuery(() => ({
		queryKey: ['taxonomy'],
		enabled: auth.configured,
		staleTime: Infinity,
		queryFn: () => listTaxonomy(m.taxonomy_error())
	}));

	const query = createInfiniteQuery(() => ({
		queryKey: [
			'projects',
			'explore',
			debouncedQuery,
			fieldSlug,
			subfieldSlug,
			statusFilter,
			languageFilter
		],
		enabled: auth.configured,
		initialPageParam: null as SearchCursor | null,
		queryFn: async ({ pageParam }) => {
			const page = await searchListedProjects(
				{
					query: debouncedQuery,
					fieldSlug,
					subfieldSlug,
					status: statusFilter,
					languageCode: languageFilter,
					cursor: pageParam
				},
				m.explore_error()
			);
			if (pageParam == null && !hasFilters) await writeExploreCache(page.projects);
			return page;
		},
		getNextPageParam: (lastPage) => lastPage.nextCursor
	}));

	const projects = $derived((query.data?.pages ?? []).flatMap((page) => page.projects));
	const fields = $derived(fieldsOf(taxonomyQuery.data ?? []));
	const selectedField = $derived(nodeBySlug(taxonomyQuery.data, fieldSlug, 'field'));
	const subfields = $derived(
		selectedField ? subfieldsOf(taxonomyQuery.data ?? [], selectedField.id) : []
	);

	function onQueryInput(event: Event) {
		const target = event.currentTarget;
		if (!(target instanceof HTMLInputElement)) return;
		debouncer.push(target.value);
	}

	function onFieldChange(event: Event) {
		const target = event.currentTarget;
		if (!(target instanceof HTMLSelectElement)) return;
		fieldSlug = target.value;
		const field = nodeBySlug(taxonomyQuery.data, fieldSlug, 'field');
		const stillValid =
			field != null &&
			subfieldsOf(taxonomyQuery.data ?? [], field.id).some((node) => node.slug === subfieldSlug);
		if (!stillValid) subfieldSlug = '';
	}

	function fieldText(project: ListedProject): string {
		return taxonomyLine(project.field_slug, project.subfield_slug);
	}
</script>

<section data-testid="explore-page">
	<h1 class="font-display text-4xl">{m.explore_title()}</h1>

	{#if auth.configured}
		<form
			class="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-5"
			onsubmit={(event) => event.preventDefault()}
		>
			<label class="flex flex-col gap-1 md:col-span-2 xl:col-span-1">
				<span class="font-semibold">{m.explore_search_label()}</span>
				<input
					class="input-bordered input"
					type="search"
					maxlength={SEARCH_QUERY_MAX_LENGTH}
					placeholder={m.explore_search_placeholder()}
					data-testid="explore-query"
					oninput={onQueryInput}
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.field_discipline()}</span>
				<select
					class="select-bordered select"
					bind:value={fieldSlug}
					onchange={onFieldChange}
					data-testid="explore-field"
				>
					<option value="">{m.explore_field_any()}</option>
					{#each fields as field (field.id)}
						<option value={field.slug}>{taxonomyLabel(field.slug)}</option>
					{/each}
				</select>
			</label>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.field_subfield()}</span>
				<select
					class="select-bordered select"
					bind:value={subfieldSlug}
					disabled={selectedField == null || subfields.length === 0}
					data-testid="explore-subfield"
				>
					<option value="">{m.explore_subfield_any()}</option>
					{#each subfields as subfield (subfield.id)}
						<option value={subfield.slug}>{taxonomyLabel(subfield.slug)}</option>
					{/each}
				</select>
			</label>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.explore_status_label()}</span>
				<select
					class="select-bordered select"
					bind:value={statusFilter}
					data-testid="explore-status"
				>
					<option value="">{m.explore_status_any()}</option>
					{#each listedStatuses as status (status)}
						<option value={status}>{statusLabel(status)}</option>
					{/each}
				</select>
			</label>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.explore_language_label()}</span>
				<select
					class="select-bordered select"
					bind:value={languageFilter}
					data-testid="explore-language"
				>
					<option value="">{m.explore_language_any()}</option>
					{#each LANGUAGE_OPTIONS as option (option.code)}
						<option value={option.code}>{languageLabel(option.code, activeLocale)}</option>
					{/each}
				</select>
			</label>
		</form>
	{/if}

	{#if !auth.configured}
		<p class="mt-6" data-testid="explore-empty">{m.explore_empty()}</p>
	{:else if (query.isPending || query.isError) && !hasFilters && (cacheQuery.data?.length ?? 0) > 0}
		{#if query.isError}
			<p class="mt-6 text-sm text-secondary" role="status" data-testid="explore-cached-note">
				{m.explore_cached_offline()}
			</p>
		{/if}
		<ul class="mt-8 grid gap-4 md:grid-cols-2" data-testid="explore-list">
			{#each cacheQuery.data ?? [] as project (project.id)}
				<li>
					<ProjectCard
						href={resolve('/p/[id]', { id: project.id })}
						title={project.title}
						summary={project.plain_english_summary}
						fieldLabel={fieldText(project)}
						status={project.status}
						statusLabel={statusLabel(project.status)}
						ownerName={project.owner?.full_name ?? ''}
						licenseLabel={project.license ? licenseLabel(project.license) : undefined}
						languageLabel={languageLabel(project.language_code, activeLocale)}
						lineageLabel={project.forked_from_project_id ? m.project_derivative_badge() : undefined}
					/>
				</li>
			{/each}
		</ul>
	{:else if query.isPending}
		<p class="mt-6" role="status">{m.loading()}</p>
	{:else if query.isError}
		<p class="mt-6 text-error" role="alert" data-testid="explore-error">{m.explore_error()}</p>
	{:else if projects.length === 0}
		<p class="mt-6" data-testid="explore-empty">
			{hasFilters ? m.explore_no_matches() : m.explore_empty()}
		</p>
	{:else}
		<ul class="mt-8 grid gap-4 md:grid-cols-2" data-testid="explore-list">
			{#each projects as project (project.id)}
				<li>
					<ProjectCard
						href={resolve('/p/[id]', { id: project.id })}
						title={project.title}
						summary={project.plain_english_summary}
						fieldLabel={fieldText(project)}
						status={project.status}
						statusLabel={statusLabel(project.status)}
						ownerName={project.owner?.full_name ?? ''}
						licenseLabel={project.license ? licenseLabel(project.license) : undefined}
						languageLabel={languageLabel(project.language_code, activeLocale)}
						lineageLabel={project.forked_from_project_id ? m.project_derivative_badge() : undefined}
					/>
				</li>
			{/each}
		</ul>
		{#if query.hasNextPage}
			<button
				class="btn mt-6 btn-outline"
				type="button"
				disabled={query.isFetchingNextPage}
				data-testid="explore-more"
				onclick={() => query.fetchNextPage()}
			>
				{query.isFetchingNextPage ? m.loading() : m.explore_more()}
			</button>
		{/if}
	{/if}
</section>
