<!-- apps/web/src/routes/auth/mfa/+page.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth } from '#lib/auth.svelte.ts';
	import { MAX_TOTP_FACTORS, nextTotpFriendlyName, sessionRequiresMfa } from '#lib/mfa.ts';
	import { supabase } from '#lib/supabase.ts';
	import * as m from '#lib/paraglide/messages.js';

	type Mode = 'loading' | 'enroll' | 'verify' | 'manage';

	interface VerifiedFactor {
		id: string;
		friendly_name?: string | null;
	}

	let mode = $state<Mode>('loading');
	let verifiedFactors = $state<VerifiedFactor[]>([]);
	let factorId = $state('');
	let enrollingLabel = $state('');
	let qrCode = $state('');
	let secret = $state('');
	let code = $state('');
	let error = $state('');
	let notice = $state('');
	let copied = $state(false);
	let pending = $state(false);

	onMount(() => {
		void initialize();
	});

	async function loadVerifiedFactors(): Promise<VerifiedFactor[] | null> {
		if (!supabase) return null;
		const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
		if (listError) {
			console.error(listError);
			error = m.mfa_error_generic();
			return null;
		}
		const verified = factors.totp
			.filter((factor) => factor.status === 'verified')
			.map((factor) => ({ id: factor.id, friendly_name: factor.friendly_name }));
		verifiedFactors = verified;
		return verified;
	}

	async function startEnrollment() {
		if (!supabase) {
			error = m.mfa_error_generic();
			return;
		}
		error = '';
		notice = '';
		copied = false;
		code = '';
		pending = true;
		try {
			const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
			if (listError) {
				console.error(listError);
				error = m.mfa_error_generic();
				return;
			}
			const verified = factors.totp
				.filter((factor) => factor.status === 'verified')
				.map((factor) => ({ id: factor.id, friendly_name: factor.friendly_name }));
			verifiedFactors = verified;

			if (verified.length >= MAX_TOTP_FACTORS) {
				mode = 'manage';
				return;
			}

			const unverified = factors.all.filter(
				(factor) => factor.factor_type === 'totp' && factor.status === 'unverified'
			);
			for (const stale of unverified) {
				await supabase.auth.mfa.unenroll({ factorId: stale.id });
			}

			const friendlyName = nextTotpFriendlyName(verified);
			const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
				factorType: 'totp',
				friendlyName
			});
			if (enrollError || !enrolled) {
				console.error(enrollError);
				error = m.mfa_error_generic();
				return;
			}

			factorId = enrolled.id;
			enrollingLabel = friendlyName;
			qrCode = enrolled.totp.qr_code;
			secret = enrolled.totp.secret;
			mode = 'enroll';
		} finally {
			pending = false;
		}
	}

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

		const verified = await loadVerifiedFactors();
		if (verified === null) return;

		if (!sessionRequiresMfa(currentSession)) {
			mode = 'manage';
			return;
		}

		if (verified.length > 0) {
			factorId = verified[0].id;
			mode = 'verify';
			return;
		}

		await startEnrollment();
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
		const wasEnroll = mode === 'enroll';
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
			if (wasEnroll) {
				await loadVerifiedFactors();
				code = '';
				qrCode = '';
				secret = '';
				notice = m.mfa_enroll_success();
				mode = 'manage';
				return;
			}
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
		<h1 class="font-display text-4xl">
			{verifiedFactors.length > 0 ? m.mfa_backup_enroll_title() : m.mfa_enroll_title()}
		</h1>
		<p class="mt-3">
			{verifiedFactors.length > 0 ? m.mfa_backup_enroll_lead() : m.mfa_enroll_lead()}
		</p>
		{#if enrollingLabel}
			<p class="mt-2 text-sm font-medium opacity-80">{enrollingLabel}</p>
		{/if}

		{#if qrCode}
			<div
				class="mt-6 flex flex-col items-start gap-4 rounded-box border border-base-300 bg-base-100 p-4"
			>
				<img src={qrCode} alt={m.mfa_qr_alt()} class="h-48 w-48 rounded bg-white p-2" />
				<div class="w-full">
					<p class="text-xs font-medium opacity-75">{m.mfa_manual_secret_label()}</p>
					<div class="mt-1 flex flex-wrap items-center gap-2">
						<code
							class="rounded bg-base-200 px-2 py-1 font-mono text-xs break-all"
							data-testid="mfa-secret"
						>
							{secret}
						</code>
						<button class="btn btn-outline btn-xs" type="button" onclick={copySecret}>
							{copied ? m.mfa_secret_copied() : m.mfa_copy_secret()}
						</button>
					</div>
				</div>
			</div>
		{/if}

		<form class="mt-6 space-y-4" onsubmit={submitCode} data-testid="mfa-enroll-form">
			<label class="block">
				<span class="block text-sm font-medium">{m.mfa_code_label()}</span>
				<input
					class="input-bordered input mt-1 w-full font-mono tracking-widest"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength="6"
					required
					bind:value={code}
				/>
			</label>
			<div class="flex flex-wrap gap-3">
				<button class="btn btn-primary" type="submit" disabled={pending}>
					{m.mfa_enroll_submit()}
				</button>
				{#if verifiedFactors.length > 0}
					<button
						class="btn btn-ghost"
						type="button"
						disabled={pending}
						onclick={() => {
							mode = 'manage';
							error = '';
						}}
					>
						{m.mfa_cancel()}
					</button>
				{/if}
			</div>
		</form>
	{:else if mode === 'verify'}
		<h1 class="font-display text-4xl">{m.mfa_verify_title()}</h1>
		<p class="mt-3">{m.mfa_verify_lead()}</p>

		<form class="mt-6 space-y-4" onsubmit={submitCode} data-testid="mfa-verify-form">
			{#if verifiedFactors.length > 1}
				<label class="block">
					<span class="block text-sm font-medium">{m.mfa_factor_select_label()}</span>
					<select
						class="select-bordered select mt-1 w-full"
						bind:value={factorId}
						data-testid="mfa-factor-select"
					>
						{#each verifiedFactors as factor (factor.id)}
							<option value={factor.id}>
								{factor.friendly_name || 'Stoa Authenticator'}
							</option>
						{/each}
					</select>
				</label>
			{/if}
			<label class="block">
				<span class="block text-sm font-medium">{m.mfa_code_label()}</span>
				<input
					class="input-bordered input mt-1 w-full font-mono tracking-widest"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength="6"
					required
					bind:value={code}
				/>
			</label>
			<button class="btn btn-primary" type="submit" disabled={pending}>
				{m.mfa_verify_submit()}
			</button>
		</form>
		<p class="mt-6 text-sm opacity-75">{m.mfa_recovery_note()}</p>
	{:else}
		<h1 class="font-display text-4xl">{m.mfa_manage_title()}</h1>
		<p class="mt-3">{m.mfa_manage_lead()}</p>

		{#if notice}
			<p class="mt-4 text-sm text-success" role="status" data-testid="mfa-notice">{notice}</p>
		{/if}

		{#if verifiedFactors.length < 2}
			<div
				class="mt-6 rounded-box border border-warning/40 bg-warning/10 p-4 text-sm"
				data-testid="mfa-backup-prompt"
			>
				<p class="font-medium">{m.mfa_backup_prompt_title()}</p>
				<p class="mt-1 opacity-85">{m.mfa_backup_prompt_body()}</p>
			</div>
		{/if}

		<div class="mt-6 rounded-box border border-base-300 bg-base-100 p-4">
			<div class="flex items-center justify-between gap-2">
				<h2 class="text-sm font-semibold">{m.mfa_enrolled_heading()}</h2>
				<span class="badge badge-outline badge-sm">
					{verifiedFactors.length} / {MAX_TOTP_FACTORS}
				</span>
			</div>
			{#if verifiedFactors.length === 0}
				<p class="mt-3 text-sm opacity-75">{m.mfa_enrolled_empty()}</p>
			{:else}
				<ul class="mt-3 divide-y" data-testid="mfa-factor-list">
					{#each verifiedFactors as factor (factor.id)}
						<li class="flex items-center justify-between py-2 text-sm">
							<span>{factor.friendly_name || 'Stoa Authenticator'}</span>
							<span class="badge badge-xs badge-success">TOTP</span>
						</li>
					{/each}
				</ul>
			{/if}
		</div>

		<div class="mt-6 flex flex-wrap gap-3">
			{#if verifiedFactors.length < MAX_TOTP_FACTORS}
				<button
					class="btn btn-primary"
					type="button"
					disabled={pending}
					data-testid="mfa-add-backup"
					onclick={() => void startEnrollment()}
				>
					{verifiedFactors.length === 0 ? m.mfa_add_primary() : m.mfa_add_backup()}
				</button>
			{/if}
			<a class="btn btn-outline" href={resolve('/dashboard')} data-testid="mfa-continue">
				{m.mfa_continue_dashboard()}
			</a>
		</div>
		<p class="mt-6 text-sm opacity-75">{m.mfa_recovery_note()}</p>
	{/if}

	{#if error}
		<p class="mt-4 text-error" role="alert" data-testid="mfa-error">{error}</p>
	{/if}

	<div class="mt-8">
		<button class="btn btn-ghost btn-sm" type="button" onclick={handleSignOut}>
			{m.mfa_sign_out()}
		</button>
	</div>
</section>
