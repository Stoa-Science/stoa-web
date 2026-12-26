<!-- apps/web/src/routes/heartbeat/confirm/+page.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { confirmActivity } from '#lib/projects.ts';
	import * as m from '#lib/paraglide/messages.js';

	let token = $state('');
	let preferredChoice = $state<'active' | 'paused'>('active');
	let ready = $state(false);
	let pending = $state(false);
	let done = $state<'active' | 'paused' | ''>('');
	let error = $state('');

	onMount(() => {
		const params = new URLSearchParams(location.search);
		token = params.get('token') ?? '';
		const rawChoice = params.get('choice');
		preferredChoice = rawChoice === 'paused' ? 'paused' : 'active';
		history.replaceState({}, '', `${location.pathname}${location.hash}`);
		ready = true;
	});

	async function confirm(choice: 'active' | 'paused') {
		error = '';
		pending = true;
		try {
			const result = await confirmActivity(token, choice);
			if (result === 'active' || result === 'paused') done = result;
			else error = m.heartbeat_confirm_invalid();
		} catch (caught) {
			console.error(caught);
			error = m.heartbeat_confirm_invalid();
		} finally {
			pending = false;
		}
	}
</script>

<section class="max-w-xl" data-testid="heartbeat-confirm">
	<h1 class="font-display text-4xl">{m.heartbeat_confirm_title()}</h1>
	{#if !ready}
		<p class="mt-4" role="status">{m.loading()}</p>
	{:else if token.length === 0}
		<p class="mt-4" data-testid="heartbeat-confirm-missing">{m.heartbeat_confirm_missing()}</p>
	{:else if done === 'active'}
		<p class="mt-4" role="status" data-testid="heartbeat-confirm-done">
			{m.heartbeat_confirm_done_active()}
		</p>
	{:else if done === 'paused'}
		<p class="mt-4" role="status" data-testid="heartbeat-confirm-done">
			{m.heartbeat_confirm_done_paused()}
		</p>
	{:else}
		<p class="mt-4">{m.heartbeat_confirm_lead()}</p>
		<div class="mt-6 flex flex-wrap gap-3">
			<button
				class={preferredChoice === 'active' ? 'btn btn-primary' : 'btn btn-outline'}
				type="button"
				disabled={pending}
				data-testid="heartbeat-confirm-active"
				onclick={() => void confirm('active')}
			>
				{m.heartbeat_confirm_active()}
			</button>
			<button
				class={preferredChoice === 'paused' ? 'btn btn-primary' : 'btn btn-outline'}
				type="button"
				disabled={pending}
				data-testid="heartbeat-confirm-paused"
				onclick={() => void confirm('paused')}
			>
				{m.heartbeat_confirm_paused()}
			</button>
		</div>
		{#if error}<p class="mt-3 text-error" role="alert">{error}</p>{/if}
	{/if}
</section>
