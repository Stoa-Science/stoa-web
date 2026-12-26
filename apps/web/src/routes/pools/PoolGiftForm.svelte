<!-- apps/web/src/routes/pools/PoolGiftForm.svelte -->
<script lang="ts">
	import {
		cardChargeCents,
		formatUsdFromBase,
		formatUsdFromCents,
		parseGiftDollars,
		splitFieldPoolUsdcBase
	} from '@stoa/fiat';
	import { isSafeHttpUrl, type TaxonomyNode } from '@stoa/types';
	import { resolve } from '$app/paths';
	import { startFieldPoolGift } from '#lib/pools.ts';
	import { taxonomyLabel } from '#lib/taxonomy.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		fieldId: string;
		subfields: TaxonomyNode[];
		signedIn: boolean;
		onrampReady: boolean;
		paymasterReady: boolean;
	}

	let { fieldId, subfields, signedIn, onrampReady, paymasterReady }: Props = $props();

	let subfieldId = $state('');
	let dollars = $state('20.00');
	let coverFee = $state(false);
	let showName = $state(false);
	let pending = $state(false);
	let notice = $state('');
	let error = $state('');

	$effect(() => {
		const valid = subfieldId === '' || subfields.some((node) => node.id === subfieldId);
		if (!valid) subfieldId = '';
	});

	const quote = $derived.by(() => {
		const base = parseGiftDollars(dollars);
		if (base == null) return null;
		const split = splitFieldPoolUsdcBase(base);
		return {
			charge: formatUsdFromCents(cardChargeCents(base, coverFee)),
			pool: formatUsdFromBase(split.pool),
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
			const result = await startFieldPoolGift({
				fieldId,
				subfieldId: subfieldId || null,
				amountUsd: dollars.trim(),
				coverProcessingFee: coverFee,
				showName
			});
			if (result.status === 'ready') {
				if (!isSafeHttpUrl(result.redirectUrl)) {
					error = m.pool_gift_error();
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
			if (result.status === 'invalid_field') {
				error = m.pool_gift_invalid_field();
				return;
			}
			if (result.status === 'sign_in') {
				error = m.donate_sign_in();
				return;
			}
			error = m.pool_gift_error();
		} catch (caught) {
			console.error(caught);
			error = m.pool_gift_error();
		} finally {
			pending = false;
		}
	}
</script>

<section class="rounded-box border border-base-300 bg-base-100 p-6" data-testid="pool-gift-panel">
	<h2 class="font-display text-2xl">{m.pool_gift_heading()}</h2>
	<p class="mt-2 max-w-2xl text-sm opacity-80">{m.pool_gift_lead()}</p>

	{#if !onrampReady}
		<p class="mt-4 text-sm" data-testid="pool-gift-not-setup">{m.donate_not_setup()}</p>
	{:else if !paymasterReady}
		<p class="mt-4 text-sm" data-testid="pool-gift-paymaster">
			{m.donate_paymaster_not_setup()}
		</p>
	{/if}

	<form class="mt-4 grid max-w-md gap-4" onsubmit={(event) => void submit(event)}>
		{#if subfields.length > 0}
			<label class="flex flex-col gap-1">
				<span class="font-semibold">{m.pool_gift_subfield_label()}</span>
				<select
					class="select-bordered select"
					bind:value={subfieldId}
					data-testid="pool-gift-subfield"
				>
					<option value="">{m.pool_gift_subfield_any()}</option>
					{#each subfields as node (node.id)}
						<option value={node.id}>{taxonomyLabel(node.slug)}</option>
					{/each}
				</select>
			</label>
		{/if}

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
				data-testid="pool-gift-amount"
			/>
		</label>

		<label class="flex items-start gap-2">
			<input
				class="checkbox mt-1"
				type="checkbox"
				bind:checked={coverFee}
				data-testid="pool-gift-fee"
			/>
			<span>{m.donate_fee()}</span>
		</label>

		<label class="flex items-start gap-2">
			<input
				class="checkbox mt-1"
				type="checkbox"
				bind:checked={showName}
				data-testid="pool-gift-show-name"
			/>
			<span>{m.pool_gift_show_name()}</span>
		</label>

		{#if quote}
			<dl class="grid gap-1 rounded-box bg-base-200 p-4 text-sm" data-testid="pool-gift-split">
				<div class="flex justify-between gap-4">
					<dt>{m.pool_gift_pool_share()}</dt>
					<dd data-testid="pool-gift-pool-share">{quote.pool}</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt>{m.pool_gift_treasury_share()}</dt>
					<dd data-testid="pool-gift-treasury-share">{quote.treasury}</dd>
				</div>
				<div class="flex justify-between gap-4 font-semibold">
					<dt>{m.donate_charge()}</dt>
					<dd data-testid="pool-gift-charge">{quote.charge}</dd>
				</div>
			</dl>
		{/if}

		{#if signedIn}
			<button
				class="btn btn-primary"
				type="submit"
				disabled={pending || quote == null}
				data-testid="pool-gift-submit"
			>
				{m.pool_gift_submit()}
			</button>
		{:else}
			<a class="btn btn-primary" href={resolve('/sign-in')} data-testid="pool-gift-sign-in">
				{m.donate_sign_in()}
			</a>
		{/if}
	</form>

	{#if notice}
		<p class="mt-3 text-sm" role="status" data-testid="pool-gift-notice">{notice}</p>
	{/if}
	{#if error}
		<p class="mt-3 text-sm text-error" role="alert" data-testid="pool-gift-error">{error}</p>
	{/if}
</section>
