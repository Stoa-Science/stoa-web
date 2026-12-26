<!-- apps/web/src/routes/p/[id]/DonateForm.svelte -->
<script lang="ts">
	import {
		cardChargeCents,
		formatUsdFromBase,
		formatUsdFromCents,
		parseGiftDollars,
		splitUsdcBase
	} from '@stoa/fiat';
	import { isSafeHttpUrl, type ProjectStatus } from '@stoa/types';
	import { resolve } from '$app/paths';
	import { startGift } from '#lib/fiat.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		projectId: string;
		status: ProjectStatus;
		signedIn: boolean;
		onrampReady: boolean;
		paymasterReady: boolean;
	}

	let { projectId, status, signedIn, onrampReady, paymasterReady }: Props = $props();

	let dollars = $state('10.00');
	let coverFee = $state(false);
	let showName = $state(false);
	let pending = $state(false);
	let notice = $state('');
	let error = $state('');

	const open = $derived(status === 'active' || status === 'open_foundation');
	const quote = $derived.by(() => {
		const base = parseGiftDollars(dollars);
		if (base == null) return null;
		const split = splitUsdcBase(base);
		return {
			charge: formatUsdFromCents(cardChargeCents(base, coverFee)),
			project: formatUsdFromBase(split.project),
			discipline: formatUsdFromBase(split.discipline),
			treasury: formatUsdFromBase(split.treasury)
		};
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		notice = '';
		error = '';
		if (!signedIn || quote == null) return;
		pending = true;
		try {
			const result = await startGift({
				projectId,
				amountUsd: dollars.trim(),
				coverProcessingFee: coverFee,
				showName
			});
			if (result.status === 'ready') {
				if (!isSafeHttpUrl(result.redirectUrl)) {
					error = m.donate_error();
					return;
				}
				window.location.assign(result.redirectUrl);
				return;
			}
			if (
				result.status === 'not_set_up' ||
				result.status === 'test_mode_only' ||
				result.status === 'refused'
			) {
				notice = m.donate_not_setup();
				return;
			}
			if (result.status === 'not_open') {
				error = m.donate_not_open();
				return;
			}
			error = m.donate_error();
		} catch (caught) {
			console.error(caught);
			error = m.donate_error();
		} finally {
			pending = false;
		}
	}
</script>

<section class="mt-8" data-testid="donate-panel">
	<h2 class="font-display text-2xl">{m.donate_heading()}</h2>
	<p class="mt-2 max-w-2xl">{m.donate_lead()}</p>

	{#if status === 'draft'}
		<p class="mt-4" data-testid="donate-closed">{m.donate_draft()}</p>
	{:else if status === 'halted'}
		<p class="mt-4" data-testid="donate-closed">{m.donate_halted()}</p>
	{:else if status === 'paused'}
		<p class="mt-4" data-testid="donate-closed">{m.donate_paused()}</p>
	{:else if status === 'completed'}
		<p class="mt-4" data-testid="donate-closed">{m.donate_completed()}</p>
	{:else if open}
		{#if !onrampReady}
			<p class="mt-4" data-testid="donate-not-setup">{m.donate_not_setup()}</p>
		{:else if !paymasterReady}
			<p class="mt-4" data-testid="donate-paymaster">{m.donate_paymaster_not_setup()}</p>
		{/if}

		<form class="mt-4 grid max-w-md gap-4" onsubmit={submit}>
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.donate_amount()}</span>
				<input
					class="input-bordered input"
					name="amount"
					type="text"
					inputmode="decimal"
					autocomplete="off"
					required
					bind:value={dollars}
					data-testid="donate-amount"
				/>
			</label>
			<label class="flex items-start gap-2">
				<input
					class="checkbox mt-1"
					type="checkbox"
					bind:checked={coverFee}
					data-testid="donate-fee"
				/>
				<span>{m.donate_fee()}</span>
			</label>
			<label class="flex items-start gap-2">
				<input
					class="checkbox mt-1"
					type="checkbox"
					bind:checked={showName}
					data-testid="donate-show-name"
				/>
				<span>{m.donate_show_name()}</span>
			</label>

			{#if quote}
				<dl class="grid gap-1" data-testid="donate-split">
					<div class="flex justify-between gap-4">
						<dt>{m.donate_project_share()}</dt>
						<dd>{quote.project}</dd>
					</div>
					<div class="flex justify-between gap-4">
						<dt>{m.donate_discipline_share()}</dt>
						<dd>{quote.discipline}</dd>
					</div>
					<div class="flex justify-between gap-4">
						<dt>{m.donate_treasury_share()}</dt>
						<dd>{quote.treasury}</dd>
					</div>
					<div class="flex justify-between gap-4 font-semibold">
						<dt>{m.donate_charge()}</dt>
						<dd data-testid="donate-charge">{quote.charge}</dd>
					</div>
				</dl>
			{/if}

			{#if signedIn}
				<button
					class="btn btn-primary"
					type="submit"
					disabled={pending || quote == null}
					data-testid="donate-submit"
				>
					{m.donate_submit()}
				</button>
			{:else}
				<a class="btn btn-primary" href={resolve('/sign-in')} data-testid="donate-sign-in">
					{m.donate_sign_in()}
				</a>
			{/if}
		</form>
		{#if notice}<p class="mt-3" role="status" data-testid="donate-notice">{notice}</p>{/if}
		{#if error}<p class="mt-3 text-error" role="alert" data-testid="donate-error">{error}</p>{/if}
	{/if}
</section>
