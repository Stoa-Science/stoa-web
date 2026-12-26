<!-- apps/web/src/lib/porch/ReplyForm.svelte -->
<script lang="ts">
	import { postReply } from '#lib/projects.ts';
	import { queryClient } from '#lib/query.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		parentId: string;
	}

	let { projectId, parentId }: Props = $props();

	let body = $state('');
	let error = $state('');
	let pending = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		pending = true;
		try {
			await postReply({ project_id: projectId, parent_id: parentId, body }, m.review_error());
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

<form class="mt-3 flex flex-col gap-2" onsubmit={submit}>
	<label class="flex flex-col gap-1">
		<span class="text-sm font-semibold">{m.review_reply_label()}</span>
		<textarea
			class="textarea-bordered textarea min-h-20"
			required
			bind:value={body}
			data-testid="review-reply-body"></textarea>
	</label>
	<button
		class="btn w-fit btn-outline"
		type="submit"
		disabled={pending}
		data-testid="review-reply-submit"
	>
		{m.review_reply_submit()}
	</button>
	{#if error}<p class="text-error" role="alert">{error}</p>{/if}
</form>
