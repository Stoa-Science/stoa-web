<!-- apps/web/src/routes/auth/callback/+page.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth } from '#lib/auth.svelte.ts';
	import { sessionRequiresMfa } from '#lib/mfa.ts';
	import * as m from '#lib/paraglide/messages.js';

	let error = $state('');

	onMount(() => {
		void finish();
	});

	async function finish() {
		try {
			await auth.completeCallback(page.url);
			await goto(sessionRequiresMfa(auth.session) ? resolve('/auth/mfa') : resolve('/dashboard'));
		} catch (caught) {
			console.error(caught);
			error = m.sign_in_error();
		}
	}
</script>

<section data-testid="auth-callback">
	{#if error}
		<p class="text-error" role="alert">{error}</p>
		<a class="btn mt-4 btn-primary" href={resolve('/sign-in')}>{m.nav_sign_in()}</a>
	{:else}
		<p role="status">{m.loading()}</p>
	{/if}
</section>
