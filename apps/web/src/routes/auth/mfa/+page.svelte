<!-- apps/web/src/routes/auth/mfa/+page.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth } from '#lib/auth.svelte.ts';
	import { sessionRequiresMfa } from '#lib/mfa.ts';
	import { supabase } from '#lib/supabase.ts';
	import * as m from '#lib/paraglide/messages.js';

	type Mode = 'loading' | 'enroll' | 'verify';

	let mode = $state<Mode>('loading');
	let factorId = $state('');
	let qrCode = $state('');
	let secret = $state('');
	let code = $state('');
	let error = $state('');
	let copied = $state(false);
	let pending = $state(false);

	onMount(() => {
		void initialize();
	});

	async function initialize() {
		if (!supabase) {
			error = m.mfa_error_generic();
			return;
		}
		const { data: sessionData } = await supabase.auth.getSession();
		const currentSession = sessionData.session;
		if (!currentSession) {
			await goto(resolve('/sign-in'));
			return;
		}
		if (!sessionRequiresMfa(currentSession)) {
			await goto(resolve('/dashboard'));
			return;
		}

		const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
		if (listError) {
			console.error(listError);
			error = m.mfa_error_generic();
			return;
		}

		const verifiedTotp = factors.totp.find((factor) => factor.status === 'verified');
		if (verifiedTotp) {
			factorId = verifiedTotp.id;
			mode = 'verify';
			return;
		}

		// Clean up any stale unverified TOTP factors before enrolling a fresh one.
		const unverified = factors.all.filter(
			(factor) => factor.factor_type === 'totp' && factor.status === 'unverified'
		);
		for (const stale of unverified) {
			await supabase.auth.mfa.unenroll({ factorId: stale.id });
		}

		const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
			factorType: 'totp',
			friendlyName: 'Stoa Authenticator'
		});
		if (enrollError || !enrolled) {
			console.error(enrollError);
			error = m.mfa_error_generic();
			return;
		}

		factorId = enrolled.id;
		qrCode = enrolled.totp.qr_code;
		secret = enrolled.totp.secret;
		mode = 'enroll';
	}

	async function copySecret() {
		if (!secret || typeof navigator === 'undefined' || !navigator.clipboard) return;
		try {
			await navigator.clipboard.writeText(secret);
			copied = true;
		} catch (caught) {
			console.error(caught);
		}
	}

	async function submitCode(event: SubmitEvent) {
		event.preventDefault();
		if (!supabase || !factorId || pending) return;
		const cleaned = code.replace(/\s+/g, '');
		if (!/^\d{6}$/.test(cleaned)) {
			error = m.mfa_error_code();
			return;
		}
		error = '';
		pending = true;
		try {
			const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
				factorId
			});
			if (challengeError || !challenge) {
				console.error(challengeError);
				error = m.mfa_error_code();
				return;
			}
			const { error: verifyError } = await supabase.auth.mfa.verify({
				factorId,
				challengeId: challenge.id,
				code: cleaned
			});
			if (verifyError) {
				console.error(verifyError);
				error = m.mfa_error_code();
				return;
			}
			await supabase.auth.refreshSession();
			await goto(resolve('/dashboard'));
		} catch (caught) {
			console.error(caught);
			error = m.mfa_error_generic();
		} finally {
			pending = false;
		}
	}

	async function handleSignOut() {
		await auth.signOut();
		await goto(resolve('/sign-in'));
	}
</script>

<section class="max-w-lg" data-testid="mfa-page">
	{#if mode === 'loading'}
		<p role="status">{m.loading()}</p>
	{:else if mode === 'enroll'}
		<h1 class="font-display text-4xl">{m.mfa_enroll_title()}</h1>
		<p class="mt-3">{m.mfa_enroll_lead()}</p>

		{#if qrCode}
			<div
				class="mt-6 flex flex-col items-start gap-4 rounded-box border border-base-300 bg-base-100 p-4"
			>
				<img
					src={qrCode}
					alt={m.mfa_qr_alt()}
					class="h-48 w-48 rounded bg-white p-2"
					data-testid="mfa-qr-code"
				/>
				<div class="w-full">
					<p class="text-sm font-semibold">{m.mfa_manual_secret_label()}</p>
					<div class="mt-1 flex flex-wrap items-center gap-2">
						<code
							class="rounded bg-base-200 px-2 py-1 font-mono text-sm break-all"
							data-testid="mfa-manual-secret"
						>
							{secret}
						</code>
						<button type="button" class="btn btn-outline btn-xs" onclick={() => void copySecret()}>
							{copied ? m.mfa_secret_copied() : m.mfa_copy_secret()}
						</button>
					</div>
				</div>
			</div>
		{/if}

		<form class="mt-6 flex flex-col gap-3" onsubmit={submitCode}>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.mfa_code_label()}</span>
				<input
					class="input-bordered input font-mono tracking-widest"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength="6"
					required
					placeholder="123456"
					bind:value={code}
					data-testid="mfa-code-input"
				/>
			</label>
			<button class="btn btn-primary" type="submit" disabled={pending} data-testid="mfa-submit">
				{m.mfa_enroll_submit()}
			</button>
		</form>
	{:else}
		<h1 class="font-display text-4xl">{m.mfa_verify_title()}</h1>
		<p class="mt-3">{m.mfa_verify_lead()}</p>

		<form class="mt-6 flex flex-col gap-3" onsubmit={submitCode}>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.mfa_code_label()}</span>
				<input
					class="input-bordered input font-mono tracking-widest"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength="6"
					required
					placeholder="123456"
					bind:value={code}
					data-testid="mfa-code-input"
				/>
			</label>
			<button class="btn btn-primary" type="submit" disabled={pending} data-testid="mfa-submit">
				{m.mfa_verify_submit()}
			</button>
		</form>
	{/if}

	{#if error}
		<p class="mt-4 text-error" role="alert" data-testid="mfa-error">{error}</p>
	{/if}

	<p class="mt-6 text-sm text-base-content/75">{m.mfa_recovery_note()}</p>
	<div class="mt-4">
		<button class="btn btn-ghost btn-sm" type="button" onclick={() => void handleSignOut()}>
			{m.mfa_sign_out()}
		</button>
	</div>
</section>
