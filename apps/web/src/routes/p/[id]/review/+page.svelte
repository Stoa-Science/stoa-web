<!-- apps/web/src/routes/p/[id]/review/+page.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { getProject } from '#lib/projects.ts';
	import { readPublishingStatus } from '#lib/publishing.ts';
	import ReviewForum from '#lib/porch/ReviewForum.svelte';
	import RevisionDiff from '#lib/porch/RevisionDiff.svelte';
	import RevisionTimeline from '#lib/porch/RevisionTimeline.svelte';
	import * as m from '#lib/paraglide/messages.js';

	const id = $derived(page.params.id ?? '');
	let selectedFromHash = $state('');
	let selectedToHash = $state('');

	const projectQuery = createQuery(() => ({
		queryKey: ['projects', id],
		enabled: auth.configured && id.length > 0,
		queryFn: () => getProject(id, m.project_missing())
	}));

	const publishingStatusQuery = createQuery(() => ({
		queryKey: ['publishing-status'],
		queryFn: () => readPublishingStatus(),
		staleTime: 30_000
	}));

	function compareRevisions(fromHash: string, toHash: string) {
		selectedFromHash = fromHash;
		selectedToHash = toHash;
		document
			.getElementById('revision-diff')
			?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
</script>

<section data-testid="review-page">
	<h1 class="font-display text-4xl">{m.review_title()}</h1>
	<p class="mt-2">
		<a href={resolve('/p/[id]', { id })}>{m.review_back()}</a>
	</p>
	<div class="mt-8 grid gap-8 lg:grid-cols-2">
		<RevisionTimeline projectId={id} oncompare={compareRevisions} />
		<ReviewForum projectId={id} />
	</div>
	<RevisionDiff
		projectId={id}
		projectHalted={projectQuery.data?.status === 'halted'}
		publishingEnabled={publishingStatusQuery.data?.enabled === true}
		{selectedFromHash}
		{selectedToHash}
	/>
</section>
