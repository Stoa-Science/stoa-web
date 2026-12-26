<!-- apps/web/src/routes/auth/desktop/+page.svelte -->
<script lang="ts">
	import { createClient } from '@supabase/supabase-js';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		PUBLIC_SUPABASE_ANON_KEY,
		PUBLIC_SUPABASE_URL,
		PUBLIC_TURNSTILE_SITE_KEY
	} from '$app/env/public';
	import { validateDesktopRedirect } from '#lib/mfa.ts';
	import TurnstileWidget from '#lib/TurnstileWidget.svelte';
	import * as m from '#lib/paraglide/messages.js';

	const validated = $derived(
		validateDesktopRedirect(
			page.url.searchParams.get('redirect'),
			page.url.searchParams.get('state')
		)
	);
	const captchaEnabled = PUBLIC_TURNSTILE_SITE_KEY.length > 0;
	const supabaseConfigured = PUBLIC_SUPABASE_ANON_KEY.length > 0;

	let email = $state('');
	let password = $state('');
	let captchaToken = $state('');
	let captchaResetKey = $state(0);
	let error = $state('');
	let pending = $state(false);

	function resetCaptcha() {
		captchaToken = '';
		captchaResetKey += 1;
	}

	function postSessionToLoopback(
		redirectUrl: string,
		stateNonce: string,
		accessToken: string,
		refreshToken: string
	) {
		const form = document.createElement('form');
		form.method = 'POST';
		form.action = redirectUrl;
		form.style.display = 'none';
		const fields: Record<string, string> = {
			access_token: accessToken,
			refresh_token: refreshToken,
			state: stateNonce
		};
		for (const [name, value] of Object.entries(fields)) {
			const input = document.createElement('input');
			input.type = 'hidden';
			input.name = name;
			input.value = value;
			form.appendChild(input);
		}
		document.body.appendChild(form);
		form.submit();
		form.remove();
	}

	async function submitSignIn(event: SubmitEvent) {
		event.preventDefault();
		if (!validated || !supabaseConfigured || pending) return;
		if (captchaEnabled && !captchaToken) return;
		error = '';
		pending = true;
		try {
			// Ephemeral in-memory client so browser sessions on stoa-web are untouched.
			const ephemeral = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
				auth: {
					persistSession: false,
					autoRefreshToken: false,
					detectSessionInUrl: false
				}
			});
			const { data, error: authError } = await ephemeral.auth.signInWithPassword({
				email: email.trim(),
				password,
				options: captchaToken ? { captchaToken } : undefined
			});
			if (authError || !data.session) {
				error = m.sign_in_error();
				return;
			}
			postSessionToLoopback(
				validated.redirectUrl,
				validated.state,
				data.session.access_token,
				data.session.refresh_token
			);
		} catch (caught) {
			console.error(caught);
			error = m.sign_in_error();
		} finally {
			password = '';
			resetCaptcha();
			pending = false;
		}
	}
</script>

<section class="max-w-lg" data-testid="desktop-auth-page">
	<h1 class="font-display text-4xl">{m.desktop_auth_title()}</h1>
	<p class="mt-3">{m.desktop_auth_lead()}</p>

	{#if !validated}
		<p class="mt-6 text-error" role="alert" data-testid="desktop-auth-invalid">
			{m.desktop_auth_invalid()}
		</p>
	{:else}
		<form class="mt-6 space-y-4" onsubmit={submitSignIn} data-testid="desktop-auth-form">
			<label class="block">
				<span class="block text-sm font-medium">{m.sign_in_email_label()}</span>
				<input
					class="input-bordered input mt-1 w-full"
					type="email"
					autocomplete="email"
					required
					bind:value={email}
				/>
			</label>
			<label class="block">
				<span class="block text-sm font-medium">{m.sign_in_password_label()}</span>
				<input
					class="input-bordered input mt-1 w-full"
					type="password"
					autocomplete="current-password"
					required
					bind:value={password}
				/>
			</label>

			{#if captchaEnabled}
				{#key captchaResetKey}
					<TurnstileWidget
						siteKey={PUBLIC_TURNSTILE_SITE_KEY}
						onToken={(token) => {
							captchaToken = token ?? '';
						}}
					/>
				{/key}
			{/if}

			<button
				class="btn btn-primary"
				type="submit"
				disabled={pending || (captchaEnabled && !captchaToken)}
			>
				{m.desktop_auth_submit()}
			</button>
		</form>

		{#if error}
			<p class="mt-4 text-error" role="alert" data-testid="desktop-auth-error">{error}</p>
		{/if}

		<p class="mt-6 text-sm opacity-75">
			{m.desktop_auth_porch_hint()}
			<a class="link" href={resolve('/sign-in')}>{m.nav_sign_in()}</a>
		</p>
	{/if}
</section>
