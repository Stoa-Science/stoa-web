<!-- apps/web/src/lib/porch/ReviewForum.svelte -->
<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { resolve } from '$app/paths';
	import type { ReviewCategory } from '@stoa/types';
	import { auth } from '#lib/auth.svelte.ts';
	import { categoryLabel } from '#lib/labels.ts';
	import { getProject, listReviews, listRevisions, postReview } from '#lib/projects.ts';
	import { queryClient } from '#lib/query.ts';
	import { groupReviewThreads, labelRevisions, revisionLabelsByHash } from '#lib/revisions.ts';
	import * as m from '#lib/paraglide/messages.js';
	import ReplyForm from './ReplyForm.svelte';

	interface Props {
		projectId: string;
	}

	let { projectId }: Props = $props();

	const categories: ReviewCategory[] = [
		'peer_review',
		'reproducibility_check',
		'fraud_flag',
		'question'
	];

	let category = $state<ReviewCategory>('reproducibility_check');
	let body = $state('');
	let chosenId = $state('');
	let error = $state('');
	let pending = $state(false);

	const projectQuery = createQuery(() => ({
		queryKey: ['projects', projectId],
		enabled: auth.configured && projectId.length > 0,
		queryFn: () => getProject(projectId, m.project_missing())
	}));
	const revisionQuery = createQuery(() => ({
		queryKey: ['revisions', projectId],
		enabled: auth.configured && projectId.length > 0 && projectQuery.isSuccess,
		queryFn: () => listRevisions(projectId, m.explore_error())
	}));
	const reviewQuery = createQuery(() => ({
		queryKey: ['reviews', projectId],
		enabled: auth.configured && projectId.length > 0 && projectQuery.isSuccess,
		queryFn: () => listReviews(projectId, m.explore_error())
	}));

	const revisions = $derived(labelRevisions(revisionQuery.data ?? []));
	const revisionLabelByHash = $derived(revisionLabelsByHash(revisions));
	const revisionId = $derived(chosenId || revisions.at(-1)?.id || '');
	const listed = $derived(projectQuery.data != null && projectQuery.data.status !== 'draft');
	const groupedThreads = $derived(groupReviewThreads(reviewQuery.data ?? []));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		const revision = revisions.find((item) => item.id === revisionId);
		if (!revision) {
			error = m.review_revision_empty();
			return;
		}
		pending = true;
		try {
			await postReview(
				{
					project_id: projectId,
					category,
					body,
					commit_hash: revision.commit_hash
				},
				m.review_error()
			);
			body = '';
			await queryClient.invalidateQueries({ queryKey: ['reviews', projectId] });
		} catch (caught) {
			console.error(caught);
			error = m.review_error();
		} finally {
			pending = false;
		}
	}
</script>

<section data-testid="review-forum">
	<h2 class="font-display text-2xl">{m.review_title()}</h2>

	{#if projectQuery.isPending || (projectQuery.isSuccess && reviewQuery.isPending)}
		<p class="mt-3" role="status">{m.loading()}</p>
	{:else if projectQuery.isError}
		<p class="mt-3 text-error" role="alert">{m.project_missing()}</p>
	{:else if groupedThreads.roots.length === 0}
		<p class="mt-3" data-testid="review-empty">{m.review_empty()}</p>
	{:else}
		<ul class="mt-3 space-y-4" data-testid="review-list">
			{#each groupedThreads.roots as thread (thread.id)}
				{const threadReplies = $derived(groupedThreads.repliesByParent[thread.id] ?? [])}
				<li class="rounded-box border border-base-300 p-4" data-testid="review-item">
					<p class="text-sm font-semibold text-secondary">{categoryLabel(thread.category)}</p>
					<p class="text-sm">
						{(thread.commit_hash ? revisionLabelByHash[thread.commit_hash] : undefined) ??
							'A revision'}
					</p>
					<p class="mt-2 text-sm opacity-70">
						{thread.author?.full_name ?? m.review_author_fallback()}
					</p>
					<p class="mt-2 whitespace-pre-wrap">{thread.body}</p>
					{#if threadReplies.length > 0}
						<ul class="mt-3 space-y-3 border-l border-base-300 pl-3">
							{#each threadReplies as reply (reply.id)}
								<li data-testid="review-reply">
									<p class="text-sm opacity-70">
										{reply.author?.full_name ?? m.review_author_fallback()}
									</p>
									<p class="whitespace-pre-wrap">{reply.body}</p>
								</li>
							{/each}
						</ul>
					{/if}
					{#if auth.session && listed}
						<ReplyForm {projectId} parentId={thread.id} />
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if listed && !auth.session}
		<p class="mt-6">{m.review_sign_in()}</p>
		<a class="btn mt-3 btn-primary" href={resolve('/sign-in')}>{m.nav_sign_in()}</a>
	{:else if projectQuery.data?.status === 'draft'}
		<p class="mt-6" data-testid="review-draft-closed">{m.review_draft_closed()}</p>
	{:else if listed && auth.session}
		{#if revisions.length === 0}
			<p class="mt-6" data-testid="review-needs-revision">{m.review_revision_empty()}</p>
		{:else}
			<form class="mt-6 flex max-w-2xl flex-col gap-3" onsubmit={submit}>
				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.review_category_label()}</span>
					<select
						class="select-bordered select"
						bind:value={category}
						data-testid="review-category"
					>
						{#each categories as item (item)}
							<option value={item}>{categoryLabel(item)}</option>
						{/each}
					</select>
				</label>
				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.review_revision_label()}</span>
					<select
						class="select-bordered select"
						value={revisionId}
						data-testid="review-revision"
						onchange={(event) => {
							chosenId = event.currentTarget.value;
						}}
					>
						{#each revisions as revision (revision.id)}
							<option value={revision.id}>{revision.label}</option>
						{/each}
					</select>
					<span class="text-sm opacity-70">{m.review_revision_help()}</span>
				</label>
				<label class="flex flex-col gap-1">
					<span class="font-semibold">{m.review_body_label()}</span>
					<textarea
						class="textarea-bordered textarea min-h-28"
						required
						bind:value={body}
						data-testid="review-body"></textarea>
				</label>
				<button
					class="btn w-fit btn-primary"
					type="submit"
					disabled={pending}
					data-testid="review-submit"
				>
					{m.review_submit()}
				</button>
				{#if error}<p class="text-error" role="alert">{error}</p>{/if}
			</form>
		{/if}
	{/if}
</section>
