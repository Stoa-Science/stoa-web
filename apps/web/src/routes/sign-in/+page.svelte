<!-- apps/web/src/routes/sign-in/+page.svelte -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { PUBLIC_TURNSTILE_SITE_KEY } from '$app/env/public';
	import { auth, type SignInProvider } from '#lib/auth.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import { sessionRequiresMfa, validatePasswordStrength } from '#lib/mfa.ts';
	import TurnstileWidget from '#lib/TurnstileWidget.svelte';
	import * as m from '#lib/paraglide/messages.js';

	type EmailTab = 'signin' | 'signup' | 'link' | 'reset';

	let tab = $state<EmailTab>('signin');
	let email = $state('');
	let password = $state('');
	let captchaToken = $state('');
	let pending = $state(false);
	let error = $state('');
	let notice = $state('');
	let turnstileWidget: TurnstileWidget | null = null;

	const captchaRequired = PUBLIC_TURNSTILE_SITE_KEY.length > 0;
	const strength = $derived(validatePasswordStrength(password));
	const submitDisabled = $derived(
		pending || !auth.configured || (captchaRequired && !captchaToken)
	);

	function setTab(next: EmailTab) {
		tab = next;
		error = '';
		notice = '';
		password = '';
		resetCaptcha();
	}

	function resetCaptcha() {
		captchaToken = '';
		turnstileWidget?.reset();
	}

	function callbackUrl(route: '/auth/callback' | '/dashboard'): string {
		return `${window.location.origin}${resolve(route)}`;
	}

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

	async function signInWithPassword(event: SubmitEvent) {
		event.preventDefault();
		if (!supabase || pending) return;
		error = '';
		notice = '';
		pending = true;
		try {
			const { data, error: authError } = await supabase.auth.signInWithPassword({
				email: email.trim(),
				password,
				options: captchaToken ? { captchaToken } : undefined
			});
			if (authError || !data.session) {
				error = m.sign_in_error();
				return;
			}
			await goto(sessionRequiresMfa(data.session) ? resolve('/auth/mfa') : resolve('/dashboard'));
		} catch (caught) {
			console.error(caught);
			error = m.sign_in_error();
		} finally {
			resetCaptcha();
			pending = false;
		}
	}

	async function signUp(event: SubmitEvent) {
		event.preventDefault();
		if (!supabase || pending || !strength.valid) return;
		error = '';
		notice = '';
		pending = true;
		try {
			const { data, error: authError } = await supabase.auth.signUp({
				email: email.trim(),
				password,
				options: {
					emailRedirectTo: callbackUrl('/auth/callback'),
					captchaToken: captchaToken || undefined
				}
			});
			if (authError) {
				error = m.sign_up_error();
				return;
			}
			if (data.session) {
				await goto(sessionRequiresMfa(data.session) ? resolve('/auth/mfa') : resolve('/dashboard'));
			} else {
				notice = m.sign_up_confirm_sent();
			}
		} catch (caught) {
			console.error(caught);
			error = m.sign_up_error();
		} finally {
			resetCaptcha();
			pending = false;
		}
	}

	async function sendSignInLink(event: SubmitEvent) {
		event.preventDefault();
		if (!supabase || pending) return;
		error = '';
		notice = '';
		pending = true;
		try {
			const { error: authError } = await supabase.auth.signInWithOtp({
				email: email.trim(),
				options: {
					emailRedirectTo: callbackUrl('/auth/callback'),
					captchaToken: captchaToken || undefined
				}
			});
			if (authError) {
				error = m.sign_in_error();
				return;
			}
			notice = m.sign_in_email_sent();
		} catch (caught) {
			console.error(caught);
			error = m.sign_in_error();
		} finally {
			resetCaptcha();
			pending = false;
		}
	}

	async function sendResetLink(event: SubmitEvent) {
		event.preventDefault();
		if (!supabase || pending) return;
		error = '';
		notice = '';
		pending = true;
		try {
			const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
				redirectTo: callbackUrl('/auth/callback'),
				captchaToken: captchaToken || undefined
			});
			if (authError) {
				error = m.reset_password_error();
				return;
			}
			notice = m.reset_password_sent();
		} catch (caught) {
			console.error(caught);
			error = m.reset_password_error();
		} finally {
			resetCaptcha();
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

	<div role="tablist" class="tabs-boxed mt-8 tabs" aria-label={m.sign_in_tabs_label()}>
		<button
			role="tab"
			type="button"
			class={['tab', tab === 'signin' && 'tab-active']}
			aria-selected={tab === 'signin'}
			data-testid="tab-signin"
			onclick={() => setTab('signin')}
		>
			{m.sign_in_tab_signin()}
		</button>
		<button
			role="tab"
			type="button"
			class={['tab', tab === 'signup' && 'tab-active']}
			aria-selected={tab === 'signup'}
			data-testid="tab-signup"
			onclick={() => setTab('signup')}
		>
			{m.sign_in_tab_signup()}
		</button>
		<button
			role="tab"
			type="button"
			class={['tab', tab === 'link' && 'tab-active']}
			aria-selected={tab === 'link'}
			data-testid="tab-link"
			onclick={() => setTab('link')}
		>
			{m.sign_in_tab_link()}
		</button>
		<button
			role="tab"
			type="button"
			class={['tab', tab === 'reset' && 'tab-active']}
			aria-selected={tab === 'reset'}
			data-testid="tab-reset"
			onclick={() => setTab('reset')}
		>
			{m.sign_in_tab_reset()}
		</button>
	</div>

	<div class="mt-6">
		<TurnstileWidget
			bind:this={turnstileWidget}
			siteKey={PUBLIC_TURNSTILE_SITE_KEY}
			onToken={(token) => (captchaToken = token ?? '')}
		/>
	</div>

	{#if tab === 'signin'}
		<form class="flex flex-col gap-3" onsubmit={signInWithPassword}>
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
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.sign_in_password_label()}</span>
				<input
					class="input-bordered input"
					type="password"
					required
					autocomplete="current-password"
					bind:value={password}
					data-testid="sign-in-password"
				/>
			</label>
			<button
				class="btn btn-neutral"
				type="submit"
				disabled={submitDisabled}
				data-testid="sign-in-submit"
			>
				{m.sign_in_password_submit()}
			</button>
		</form>
	{:else if tab === 'signup'}
		<form class="flex flex-col gap-3" onsubmit={signUp}>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.sign_in_email_label()}</span>
				<input
					class="input-bordered input"
					type="email"
					required
					autocomplete="email"
					bind:value={email}
					data-testid="sign-up-email"
				/>
			</label>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.sign_up_password_label()}</span>
				<input
					class="input-bordered input"
					type="password"
					required
					autocomplete="new-password"
					bind:value={password}
					data-testid="sign-up-password"
				/>
				<span class="text-sm opacity-80">{m.sign_up_password_hint()}</span>
			</label>
			<ul class="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2" data-testid="password-strength">
				<li class={strength.minLength ? 'text-success' : 'opacity-60'}>
					{m.password_strength_min()}
				</li>
				<li class={strength.hasLower ? 'text-success' : 'opacity-60'}>
					{m.password_strength_lower()}
				</li>
				<li class={strength.hasUpper ? 'text-success' : 'opacity-60'}>
					{m.password_strength_upper()}
				</li>
				<li class={strength.hasDigit ? 'text-success' : 'opacity-60'}>
					{m.password_strength_digit()}
				</li>
				<li class={strength.hasSymbol ? 'text-success' : 'opacity-60'}>
					{m.password_strength_symbol()}
				</li>
			</ul>
			<button
				class="btn btn-neutral"
				type="submit"
				disabled={submitDisabled || !strength.valid}
				data-testid="sign-up-submit"
			>
				{m.sign_up_submit()}
			</button>
		</form>
	{:else if tab === 'link'}
		<form class="flex flex-col gap-3" onsubmit={sendSignInLink}>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.sign_in_email_label()}</span>
				<input
					class="input-bordered input"
					type="email"
					required
					autocomplete="email"
					bind:value={email}
					data-testid="sign-in-link-email"
				/>
			</label>
			<button
				class="btn btn-neutral"
				type="submit"
				disabled={submitDisabled}
				data-testid="sign-in-link-submit"
			>
				{m.sign_in_email_submit()}
			</button>
		</form>
	{:else}
		<form class="flex flex-col gap-3" onsubmit={sendResetLink}>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.sign_in_email_label()}</span>
				<input
					class="input-bordered input"
					type="email"
					required
					autocomplete="email"
					bind:value={email}
					data-testid="reset-password-email"
				/>
			</label>
			<button
				class="btn btn-neutral"
				type="submit"
				disabled={submitDisabled}
				data-testid="reset-password-submit"
			>
				{m.reset_password_submit()}
			</button>
		</form>
	{/if}

	{#if notice}
		<p class="mt-4" role="status" data-testid="sign-in-notice">{notice}</p>
	{/if}
	{#if error}
		<p class="mt-4 text-error" role="alert" data-testid="form-error">{error}</p>
	{/if}
</section>
