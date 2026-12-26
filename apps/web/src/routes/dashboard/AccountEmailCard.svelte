<!-- apps/web/src/routes/dashboard/AccountEmailCard.svelte -->
<script lang="ts">
	import { classifyEmailUpdateError, isSameAccountEmail } from '#lib/account-email.ts';
	import { auth } from '#lib/auth.svelte.ts';
	import * as m from '#lib/paraglide/messages.js';

	let emailInput = $state('');
	let busy = $state(false);
	let notice = $state('');
	let error = $state('');

	const currentEmail = $derived(auth.session?.user.email?.trim() ?? '');
	const pendingEmail = $derived(auth.session?.user.new_email?.trim() ?? '');

	async function submitEmail(event: SubmitEvent) {
		event.preventDefault();
		if (!auth.session || busy) return;
		notice = '';
		error = '';

		const candidate = emailInput.trim();
		if (!candidate) {
			error = m.dashboard_email_invalid();
			return;
		}
		if (isSameAccountEmail(currentEmail, candidate)) {
			notice = m.dashboard_email_unchanged();
			return;
		}

		busy = true;
		try {
			const outcome = await auth.updateEmail(candidate);
			emailInput = '';
			notice = outcome === 'updated' ? m.dashboard_email_saved() : m.dashboard_email_confirm_sent();
		} catch (caught) {
			console.error(caught);
			const kind = classifyEmailUpdateError(caught);
			if (kind === 'in_use') error = m.dashboard_email_in_use();
			else if (kind === 'rate_limited') error = m.dashboard_email_rate_limited();
			else if (kind === 'invalid') error = m.dashboard_email_invalid();
			else error = m.dashboard_email_error();
		} finally {
			busy = false;
		}
	}
</script>

<section
	class="mt-8 max-w-xl rounded-box border border-base-300 bg-base-100 p-5"
	data-testid="dashboard-email-card"
>
	<h2 class="font-display text-2xl">{m.dashboard_email_heading()}</h2>
	<p class="mt-1 text-sm opacity-80">{m.dashboard_email_lead()}</p>

	{#if currentEmail}
		<p class="mt-3 text-sm" data-testid="dashboard-email-current">
			<span class="font-semibold">{m.dashboard_email_current()}</span>
			<span class="ml-1">{currentEmail}</span>
		</p>
	{:else}
		<p class="mt-3 text-sm opacity-80" data-testid="dashboard-email-empty">
			{m.dashboard_email_empty()}
		</p>
	{/if}

	{#if pendingEmail && !isSameAccountEmail(currentEmail, pendingEmail)}
		<p class="mt-2 text-sm text-info" role="status" data-testid="dashboard-email-pending">
			{m.dashboard_email_pending({ email: pendingEmail })}
		</p>
	{/if}

	<form class="mt-4 flex flex-col gap-3" onsubmit={submitEmail}>
		<label class="flex flex-col gap-1">
			<span class="font-semibold">{m.dashboard_email_label()}</span>
			<input
				class="input-bordered input"
				type="email"
				required
				autocomplete="email"
				placeholder={m.dashboard_email_placeholder()}
				bind:value={emailInput}
				disabled={busy}
				data-testid="dashboard-email-input"
			/>
		</label>
		<button
			class="btn w-fit btn-outline btn-sm"
			type="submit"
			disabled={busy || emailInput.trim().length === 0}
			data-testid="dashboard-email-submit"
		>
			{currentEmail ? m.dashboard_email_update() : m.dashboard_email_add()}
		</button>
		{#if notice}
			<p class="text-sm text-success" role="status" data-testid="dashboard-email-notice">
				{notice}
			</p>
		{/if}
		{#if error}
			<p class="text-sm text-error" role="alert" data-testid="dashboard-email-error">{error}</p>
		{/if}
	</form>
</section>
