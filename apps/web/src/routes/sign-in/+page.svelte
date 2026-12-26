<!-- apps/web/src/routes/sign-in/+page.svelte -->
<script lang="ts">
	import { auth, type SignInProvider } from '#lib/auth.svelte.ts';
	import * as m from '#lib/paraglide/messages.js';

	let email = $state('');
	let sent = $state(false);
	let error = $state('');
	let pending = $state(false);

	async function provider(name: SignInProvider) {
		error = '';
		pending = true;
		try {
			await auth.signInWithProvider(name);
		} catch (caught) {
			console.error(caught);
			error = m.sign_in_error();
			pending = false;
		}
	}

	async function emailLink(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		pending = true;
		try {
			await auth.sendEmailLink(email.trim());
			sent = true;
		} catch (caught) {
			console.error(caught);
			error = m.sign_in_error();
		} finally {
			pending = false;
		}
	}
</script>

<section class="max-w-lg" data-testid="sign-in-page">
	<h1 class="font-display text-4xl">{m.sign_in_title()}</h1>
	<p class="mt-3">{m.sign_in_lead()}</p>

	<div class="mt-8 flex flex-col gap-3">
		<button
			class="btn btn-primary"
			type="button"
			data-testid="sign-in-orcid"
			disabled={pending || !auth.configured}
			onclick={() => provider('custom:orcid')}
		>
			{m.sign_in_orcid()}
		</button>
		<button
			class="btn btn-outline"
			type="button"
			data-testid="sign-in-github"
			disabled={pending || !auth.configured}
			onclick={() => provider('github')}
		>
			{m.sign_in_github()}
		</button>
		<button
			class="btn btn-outline"
			type="button"
			data-testid="sign-in-google"
			disabled={pending || !auth.configured}
			onclick={() => provider('google')}
		>
			{m.sign_in_google()}
		</button>
		<button
			class="btn btn-outline"
			type="button"
			data-testid="sign-in-microsoft"
			disabled={pending || !auth.configured}
			onclick={() => provider('azure')}
		>
			{m.sign_in_microsoft()}
		</button>
	</div>

	<form class="mt-8 flex flex-col gap-3" onsubmit={emailLink}>
		<label class="flex flex-col gap-1">
			<span class="font-semibold">{m.sign_in_email_label()}</span>
			<input
				class="input-bordered input"
				type="email"
				required
				autocomplete="email"
				bind:value={email}
				data-testid="sign-in-email"
			/>
		</label>
		<button
			class="btn btn-neutral"
			type="submit"
			disabled={pending || !auth.configured}
			data-testid="sign-in-submit"
		>
			{m.sign_in_email_submit()}
		</button>
	</form>

	{#if sent}
		<p class="mt-4" role="status" data-testid="sign-in-sent">{m.sign_in_email_sent()}</p>
	{/if}
	{#if error}
		<p class="mt-4 text-error" role="alert" data-testid="form-error">{error}</p>
	{/if}
</section>
