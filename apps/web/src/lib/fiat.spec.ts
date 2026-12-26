// apps/web/src/lib/fiat.spec.ts
import { describe, expect, it } from 'vitest';
import {
	cardChargeCents,
	connectReturnUrls,
	createAccountOnboardingLink,
	createExpressAccount,
	createExpressLoginLink,
	formatStoredUsd,
	formatUsdFromBase,
	formatUsdFromCents,
	handleStripeCheckout,
	handleStripePayout,
	isStripeConnectAccountId,
	memoryCheckoutStore,
	memoryPayoutStore,
	parseGiftDollars,
	preflightStripeConnect,
	readConnectAccountStatus,
	signStripePayload,
	splitFieldPoolUsdcBase,
	splitUsdcBase,
	startFieldPoolOnramp,
	startOnramp,
	stripeConnectConfigured
} from '@stoa/fiat';

const PAYOUT = '11111111-1111-4111-8111-111111111111';

describe('usdc split', () => {
	it('matches the contract on the exit gate amount and on dust', () => {
		expect(splitUsdcBase(10_000_000n)).toEqual({
			project: 9_000_000n,
			discipline: 500_000n,
			treasury: 500_000n
		});
		expect(splitUsdcBase(1n)).toEqual({ project: 0n, discipline: 0n, treasury: 1n });
		expect(splitUsdcBase(3n)).toEqual({ project: 2n, discipline: 0n, treasury: 1n });
		for (const amount of [1n, 2n, 9_999n, 10_000n, 10_000_000n]) {
			const split = splitUsdcBase(amount);
			expect(split.project + split.discipline + split.treasury).toBe(amount);
		}
	});

	it('parses a gift and prices the optional card fee', () => {
		expect(parseGiftDollars('10.00')).toBe(10_000_000n);
		expect(parseGiftDollars('0.01')).toBe(10_000n);
		expect(parseGiftDollars('10.001')).toBeNull();
		expect(parseGiftDollars('100000')).toBeNull();
		const gift = parseGiftDollars('10.00');
		expect(gift).not.toBeNull();
		if (gift == null) return;
		expect(formatUsdFromCents(cardChargeCents(gift, false))).toBe('$10.00');
		expect(formatUsdFromCents(cardChargeCents(gift, true))).toBe('$10.30');
		expect(formatUsdFromBase(splitUsdcBase(gift).project)).toBe('$9.00');
		expect(formatUsdFromBase(splitUsdcBase(gift).discipline)).toBe('$0.50');
		expect(formatUsdFromBase(1n)).toBe('$0.000001');
	});

	it('splits direct field pool gifts 95% pool and 5% operations plus dust', () => {
		expect(splitFieldPoolUsdcBase(0n)).toEqual({ pool: 0n, treasury: 0n });
		expect(splitFieldPoolUsdcBase(10_000_000n)).toEqual({
			pool: 9_500_000n,
			treasury: 500_000n
		});
		expect(splitFieldPoolUsdcBase(1n)).toEqual({ pool: 0n, treasury: 1n });
		expect(splitFieldPoolUsdcBase(3n)).toEqual({ pool: 2n, treasury: 1n });
		for (const amount of [0n, 1n, 2n, 3n, 9_999n, 10_000n, 10_000_000n, 123_456_789n]) {
			const split = splitFieldPoolUsdcBase(amount);
			expect(split.pool + split.treasury).toBe(amount);
		}
		expect(() => splitFieldPoolUsdcBase(-1n)).toThrow('negative amount');
	});

	it('formats stored dollars with separators, cents, and negatives', () => {
		expect(formatStoredUsd('1234.5')).toBe('$1,234.50');
		expect(formatStoredUsd(12.345678)).toBe('$12.35');
		expect(formatStoredUsd('-5.00')).toBe('-$5.00');
		expect(formatStoredUsd('not-money')).toBe('$0.00');
	});
});

describe('stripe payout webhook', () => {
	const secret = 'whsec_test_stoa';
	const now = 1_700_000_000;

	async function signed(body: string, timestamp = now): Promise<string> {
		return signStripePayload(secret, body, timestamp);
	}

	function paidBody(eventId: string, livemode = false): string {
		return JSON.stringify({
			id: eventId,
			object: 'event',
			type: 'payout.paid',
			livemode,
			data: {
				object: {
					id: 'po_test_123',
					object: 'payout',
					metadata: { stoa_payout_id: PAYOUT }
				}
			}
		});
	}

	it('rejects a missing secret, a bad signature, and live mode', async () => {
		const body = paidBody('evt_live');
		const missing = await handleStripePayout({
			rawBody: body,
			signatureHeader: 't=1,v1=abcd',
			webhookSecret: null,
			nowSeconds: now,
			store: memoryPayoutStore()
		});
		expect(missing.status).toBe(503);
		expect(missing.body.status).toBe('not_set_up');

		const forged = await handleStripePayout({
			rawBody: body,
			signatureHeader: await signed(`${body} `),
			webhookSecret: secret,
			nowSeconds: now,
			store: memoryPayoutStore()
		});
		expect(forged.status).toBe(400);

		let recorded = false;
		const live = await handleStripePayout({
			rawBody: paidBody('evt_live', true),
			signatureHeader: await signed(paidBody('evt_live', true)),
			webhookSecret: secret,
			nowSeconds: now,
			store: {
				async consume() {
					recorded = true;
					return 'applied';
				}
			}
		});
		expect(live.status).toBe(400);
		expect(live.body.status).toBe('live_mode_rejected');
		expect(recorded).toBe(false);
	});

	it('applies a test payout once and ignores a replay', async () => {
		const body = paidBody('evt_paid');
		const store = memoryPayoutStore({ [PAYOUT]: { status: 'pending' } });
		const header = await signed(body);
		const first = await handleStripePayout({
			rawBody: body,
			signatureHeader: header,
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		const second = await handleStripePayout({
			rawBody: body,
			signatureHeader: header,
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(first.body.status).toBe('applied');
		expect(second.body.status).toBe('duplicate');
		expect(store.payouts.get(PAYOUT)?.status).toBe('paid');
		expect(store.payouts.get(PAYOUT)?.stripePayoutId).toBe('po_test_123');
	});

	it('marks a failed test payout and leaves an unknown event alone', async () => {
		const store = memoryPayoutStore({ [PAYOUT]: { status: 'processing' } });
		const failed = JSON.stringify({
			id: 'evt_failed',
			type: 'payout.failed',
			livemode: false,
			data: { object: { id: 'po_fail', metadata: { stoa_payout_id: PAYOUT } } }
		});
		const result = await handleStripePayout({
			rawBody: failed,
			signatureHeader: await signed(failed),
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(result.body.status).toBe('applied');
		expect(store.payouts.get(PAYOUT)?.status).toBe('failed');

		const other = JSON.stringify({ id: 'evt_other', type: 'charge.succeeded', livemode: false });
		const ignored = await handleStripePayout({
			rawBody: other,
			signatureHeader: await signed(other),
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(ignored.body.status).toBe('ignored');
		expect(store.payouts.get(PAYOUT)?.status).toBe('failed');

		const overlong = JSON.stringify({
			id: `evt_${'x'.repeat(205)}`,
			type: 'payout.paid',
			livemode: false
		});
		const overlongRes = await handleStripePayout({
			rawBody: overlong,
			signatureHeader: await signed(overlong),
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(overlongRes.status).toBe(400);
		expect(overlongRes.body.status).toBe('invalid_payload');
	});
});

describe('stripe connect onboarding', () => {
	const baseEnv = {
		STRIPE_CONNECT_API_KEY: 'sk_test_connect_key',
		PUBLIC_PORCH_URL: 'https://staging.example.test/some/path'
	};

	it('enforces test-mode keys, supports ONRAMP_API_KEY fallback only for stripe, and derives safe return URLs', () => {
		expect(preflightStripeConnect({})).toBe('not_set_up');
		expect(
			preflightStripeConnect({
				STRIPE_CONNECT_API_KEY: 'sk_live_nope',
				PUBLIC_PORCH_URL: 'https://staging.example.test'
			})
		).toBe('test_mode_only');
		expect(
			preflightStripeConnect({
				ONRAMP_PROVIDER: 'coinbase',
				ONRAMP_API_KEY: 'sk_test_wrong_provider',
				PUBLIC_PORCH_URL: 'https://staging.example.test'
			})
		).toBe('not_set_up');
		expect(
			stripeConnectConfigured({
				ONRAMP_PROVIDER: 'stripe',
				ONRAMP_API_KEY: 'sk_test_shared_sandbox',
				PUBLIC_PORCH_URL: 'https://staging.example.test'
			})
		).toBe(true);
		expect(connectReturnUrls(baseEnv)).toEqual({
			returnUrl: 'https://staging.example.test/dashboard?payouts=return',
			refreshUrl: 'https://staging.example.test/dashboard?payouts=refresh'
		});
		expect(isStripeConnectAccountId('acct_1AbCdEf99')).toBe(true);
		expect(isStripeConnectAccountId('../acct_evil')).toBe(false);
		expect(isStripeConnectAccountId('acct_1?expand=all')).toBe(false);
	});

	it('creates Express accounts idempotently and rejects invalid account ids before fetching', async () => {
		let calls = 0;
		const seen: { url: string; idempotencyKey: string | null; body: string }[] = [];
		const fetchImpl: typeof fetch = async (url, init) => {
			calls += 1;
			const headers = new Headers(init?.headers);
			seen.push({
				url: String(url),
				idempotencyKey: headers.get('idempotency-key'),
				body: String(init?.body ?? '')
			});
			return new Response(JSON.stringify({ id: 'acct_test12345' }), { status: 200 });
		};

		const created = await createExpressAccount(baseEnv, { userId: PAYOUT }, fetchImpl);
		expect(created).toEqual({ status: 'ready', accountId: 'acct_test12345' });
		expect(seen[0]?.idempotencyKey).toBe(`stoa-connect-v1-${PAYOUT}`);
		const params = new URLSearchParams(seen[0]?.body);
		expect(params.get('type')).toBe('express');
		expect(params.get('capabilities[transfers][requested]')).toBe('true');
		expect(params.get('metadata[stoa_user_id]')).toBe(PAYOUT);

		const poisoned = await readConnectAccountStatus(baseEnv, '../v1/charges', fetchImpl);
		expect(poisoned).toEqual({ status: 'unavailable' });
		expect(calls).toBe(1);
	});

	it('checks payouts_enabled, details_submitted, transfers capability, and requirements before reporting ready', async () => {
		const accountResponse =
			(payload: Record<string, unknown>): typeof fetch =>
			async () =>
				new Response(JSON.stringify(payload), { status: 200 });

		expect(
			await readConnectAccountStatus(
				baseEnv,
				'acct_ready001',
				accountResponse({
					payouts_enabled: true,
					details_submitted: true,
					capabilities: { transfers: 'active' },
					requirements: { disabled_reason: null, currently_due: [], past_due: [], errors: [] }
				})
			)
		).toEqual({ status: 'ready' });

		expect(
			await readConnectAccountStatus(
				baseEnv,
				'acct_due002',
				accountResponse({
					payouts_enabled: true,
					details_submitted: true,
					capabilities: { transfers: 'active' },
					requirements: {
						disabled_reason: null,
						currently_due: ['individual.verification.document'],
						past_due: [],
						errors: []
					}
				})
			)
		).toEqual({ status: 'pending', detailsSubmitted: true });

		expect(
			await readConnectAccountStatus(
				baseEnv,
				'acct_pend003',
				accountResponse({
					payouts_enabled: false,
					details_submitted: false,
					capabilities: { transfers: 'pending' },
					requirements: { disabled_reason: 'requirements.past_due', currently_due: [] }
				})
			)
		).toEqual({ status: 'pending', detailsSubmitted: false });
	});

	it('creates onboarding and Express login links and rejects unsafe redirect URLs', async () => {
		const linkCalls: { url: string; body: string }[] = [];
		const okFetch: typeof fetch = async (url, init) => {
			linkCalls.push({ url: String(url), body: String(init?.body ?? '') });
			return new Response(JSON.stringify({ url: 'https://connect.stripe.com/setup/e/test' }), {
				status: 200
			});
		};

		const onboarding = await createAccountOnboardingLink(
			baseEnv,
			{ accountId: 'acct_link001' },
			okFetch
		);
		expect(onboarding).toEqual({
			status: 'ready',
			redirectUrl: 'https://connect.stripe.com/setup/e/test'
		});
		const params = new URLSearchParams(linkCalls[0]?.body);
		expect(params.get('type')).toBe('account_onboarding');
		expect(params.get('return_url')).toBe('https://staging.example.test/dashboard?payouts=return');
		expect(params.get('refresh_url')).toBe(
			'https://staging.example.test/dashboard?payouts=refresh'
		);

		const login = await createExpressLoginLink(baseEnv, { accountId: 'acct_link001' }, okFetch);
		expect(login.status).toBe('ready');
		expect(linkCalls[1]?.url).toBe('https://api.stripe.com/v1/accounts/acct_link001/login_links');

		const unsafeFetch: typeof fetch = async () =>
			new Response(JSON.stringify({ url: 'javascript:alert(1)' }), { status: 200 });
		expect(
			(await createAccountOnboardingLink(baseEnv, { accountId: 'acct_link001' }, unsafeFetch))
				.status
		).toBe('unavailable');
		expect(
			(await createExpressLoginLink(baseEnv, { accountId: 'acct_link001' }, unsafeFetch)).status
		).toBe('unavailable');
	});
});

describe('stripe checkout webhook', () => {
	const secret = 'whsec_test_checkout_stoa';
	const now = 1_700_000_000;
	const poolSession = 'cs_test_pool_session_0001';
	const projectSession = 'cs_test_proj_session_0002';

	async function signed(body: string, timestamp = now): Promise<string> {
		return signStripePayload(secret, body, timestamp);
	}

	function checkoutEvent(
		eventId: string,
		type: string,
		session: Record<string, unknown>,
		livemode = false
	): string {
		return JSON.stringify({
			id: eventId,
			object: 'event',
			type,
			livemode,
			data: { object: session }
		});
	}

	it('rejects missing secret, bad signature, live mode, and live session ids', async () => {
		const paid = checkoutEvent('evt_ck_1', 'checkout.session.completed', {
			id: poolSession,
			payment_status: 'paid',
			metadata: { gift_kind: 'field_pool' }
		});

		const missing = await handleStripeCheckout({
			rawBody: paid,
			signatureHeader: await signed(paid),
			webhookSecret: null,
			nowSeconds: now,
			store: memoryCheckoutStore()
		});
		expect(missing.status).toBe(503);
		expect(missing.body.status).toBe('not_set_up');

		const forged = await handleStripeCheckout({
			rawBody: paid,
			signatureHeader: await signed(`${paid} `),
			webhookSecret: secret,
			nowSeconds: now,
			store: memoryCheckoutStore()
		});
		expect(forged.status).toBe(400);
		expect(forged.body.status).toBe('invalid_signature');

		const liveEvent = checkoutEvent(
			'evt_ck_live',
			'checkout.session.completed',
			{ id: poolSession, payment_status: 'paid' },
			true
		);
		const liveRes = await handleStripeCheckout({
			rawBody: liveEvent,
			signatureHeader: await signed(liveEvent),
			webhookSecret: secret,
			nowSeconds: now,
			store: memoryCheckoutStore({ [poolSession]: { kind: 'field_pool', status: 'pending' } })
		});
		expect(liveRes.status).toBe(400);
		expect(liveRes.body.status).toBe('live_mode_rejected');

		const liveSession = checkoutEvent('evt_ck_live_session', 'checkout.session.completed', {
			id: 'cs_live_1234567890',
			payment_status: 'paid'
		});
		const liveSessionRes = await handleStripeCheckout({
			rawBody: liveSession,
			signatureHeader: await signed(liveSession),
			webhookSecret: secret,
			nowSeconds: now,
			store: memoryCheckoutStore()
		});
		expect(liveSessionRes.status).toBe(400);
		expect(liveSessionRes.body.status).toBe('live_mode_rejected');
	});

	it('settles paid field pool and project checkouts once, ignores unpaid and replays, and closes expired ones', async () => {
		const store = memoryCheckoutStore({
			[poolSession]: { kind: 'field_pool', status: 'pending' },
			[projectSession]: { kind: 'project', status: 'pending' }
		});

		const unpaid = checkoutEvent('evt_ck_unpaid', 'checkout.session.completed', {
			id: poolSession,
			payment_status: 'unpaid',
			metadata: { gift_kind: 'field_pool' }
		});
		const unpaidRes = await handleStripeCheckout({
			rawBody: unpaid,
			signatureHeader: await signed(unpaid),
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(unpaidRes.status).toBe(200);
		expect(unpaidRes.body.status).toBe('ignored');
		expect(store.gifts.get(poolSession)?.status).toBe('pending');

		const paid = checkoutEvent('evt_ck_paid', 'checkout.session.async_payment_succeeded', {
			id: poolSession,
			payment_status: 'paid',
			metadata: { gift_kind: 'field_pool' }
		});
		const header = await signed(paid);
		const applied = await handleStripeCheckout({
			rawBody: paid,
			signatureHeader: header,
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		const replay = await handleStripeCheckout({
			rawBody: paid,
			signatureHeader: header,
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(applied.status).toBe(200);
		expect(applied.body.status).toBe('applied');
		expect(replay.body.status).toBe('duplicate');
		expect(store.gifts.get(poolSession)?.status).toBe('escrowed');

		const lateFail = checkoutEvent('evt_ck_late_fail', 'checkout.session.async_payment_failed', {
			id: poolSession,
			payment_status: 'unpaid',
			metadata: { gift_kind: 'field_pool' }
		});
		const lateFailRes = await handleStripeCheckout({
			rawBody: lateFail,
			signatureHeader: await signed(lateFail),
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(lateFailRes.body.status).toBe('ignored');
		expect(store.gifts.get(poolSession)?.status).toBe('escrowed');

		const expired = checkoutEvent('evt_ck_expired', 'checkout.session.expired', {
			id: projectSession,
			payment_status: 'unpaid',
			metadata: { project_id: PAYOUT }
		});
		const expiredRes = await handleStripeCheckout({
			rawBody: expired,
			signatureHeader: await signed(expired),
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(expiredRes.status).toBe(200);
		expect(expiredRes.body.status).toBe('applied');
		expect(store.gifts.get(projectSession)?.status).toBe('refunded');
	});

	it('returns 422 when the gift row has not landed yet so Stripe retries cleanly', async () => {
		const store = memoryCheckoutStore();
		const body = checkoutEvent('evt_ck_retry', 'checkout.session.completed', {
			id: poolSession,
			payment_status: 'paid',
			metadata: { gift_kind: 'field_pool' }
		});
		const header = await signed(body);

		const first = await handleStripeCheckout({
			rawBody: body,
			signatureHeader: header,
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(first.status).toBe(422);
		expect(first.body.status).toBe('missing_gift');

		store.gifts.set(poolSession, { kind: 'field_pool', status: 'pending' });
		const retry = await handleStripeCheckout({
			rawBody: body,
			signatureHeader: header,
			webhookSecret: secret,
			nowSeconds: now,
			store
		});
		expect(retry.status).toBe(200);
		expect(retry.body.status).toBe('applied');
		expect(store.gifts.get(poolSession)?.status).toBe('escrowed');
	});
});

describe('fiat providers', () => {
	it('does not call a provider when keys are missing or live', async () => {
		let calls = 0;
		const fetchImpl: typeof fetch = async () => {
			calls += 1;
			return new Response('{}', { status: 200 });
		};
		expect(
			(
				await startOnramp(
					{},
					{ projectId: 'p', amountUsd: '10.00', coverProcessingFee: false },
					fetchImpl
				)
			).status
		).toBe('not_set_up');
		expect(
			(
				await startOnramp(
					{ ONRAMP_PROVIDER: 'stripe', ONRAMP_API_KEY: 'sk_live_secret' },
					{ projectId: 'p', amountUsd: '10.00', coverProcessingFee: false },
					fetchImpl
				)
			).status
		).toBe('test_mode_only');
		expect(calls).toBe(0);
	});

	it('rejects non-http redirect URLs from onramp configuration or responses', async () => {
		const unsafeFetch: typeof fetch = async () =>
			new Response(JSON.stringify({ id: 'cs_test_1', url: 'javascript:alert(1)' }), {
				status: 200
			});
		expect(
			(
				await startOnramp(
					{
						ONRAMP_PROVIDER: 'stripe',
						ONRAMP_API_KEY: 'sk_test_123',
						ONRAMP_SUCCESS_URL: 'javascript:alert(1)',
						ONRAMP_CANCEL_URL: 'https://staging.example.test/cancel'
					},
					{ projectId: 'p', amountUsd: '10.00', coverProcessingFee: false },
					unsafeFetch
				)
			).status
		).toBe('not_set_up');

		expect(
			(
				await startOnramp(
					{
						ONRAMP_PROVIDER: 'stripe',
						ONRAMP_API_KEY: 'sk_test_123',
						ONRAMP_SUCCESS_URL: 'https://staging.example.test/thanks',
						ONRAMP_CANCEL_URL: 'https://staging.example.test/cancel'
					},
					{ projectId: 'p', amountUsd: '10.00', coverProcessingFee: false },
					unsafeFetch
				)
			).status
		).toBe('unavailable');
	});

	it('starts direct field pool gifts with normalized Stripe metadata and guards Coinbase address', async () => {
		const seenBodies: string[] = [];
		const stripeFetch: typeof fetch = async (_url, init) => {
			seenBodies.push(String(init?.body ?? ''));
			return new Response(
				JSON.stringify({ id: 'cs_test_pool_1', url: 'https://checkout.stripe.com/c/pay/test' }),
				{ status: 200 }
			);
		};
		const stripeEnv = {
			ONRAMP_PROVIDER: 'stripe',
			ONRAMP_API_KEY: 'sk_test_123',
			ONRAMP_SUCCESS_URL: 'https://staging.example.test/pools',
			ONRAMP_CANCEL_URL: 'https://staging.example.test/pools'
		};

		const withoutSubfield = await startFieldPoolOnramp(
			stripeEnv,
			{ fieldId: 'field-1', subfieldId: '   ', amountUsd: '20.00', coverProcessingFee: false },
			stripeFetch
		);
		expect(withoutSubfield).toEqual({
			status: 'ready',
			redirectUrl: 'https://checkout.stripe.com/c/pay/test',
			provider: 'stripe',
			reference: 'cs_test_pool_1'
		});
		const firstParams = new URLSearchParams(seenBodies[0]);
		expect(firstParams.get('metadata[gift_kind]')).toBe('field_pool');
		expect(firstParams.get('metadata[field_id]')).toBe('field-1');
		expect(firstParams.has('metadata[subfield_id]')).toBe(false);
		expect(firstParams.get('metadata[pool_share_base]')).toBe('19000000');

		const withSubfield = await startFieldPoolOnramp(
			stripeEnv,
			{ fieldId: 'field-1', subfieldId: 'sub-2', amountUsd: '20.00', coverProcessingFee: true },
			stripeFetch
		);
		expect(withSubfield.status).toBe('ready');
		const secondParams = new URLSearchParams(seenBodies[1]);
		expect(secondParams.get('metadata[subfield_id]')).toBe('sub-2');

		const liveRefused = await startFieldPoolOnramp(
			{ ...stripeEnv, ONRAMP_API_KEY: 'sk_live_nope' },
			{ fieldId: 'field-1', amountUsd: '20.00', coverProcessingFee: false },
			stripeFetch
		);
		expect(liveRefused.status).toBe('test_mode_only');

		let coinbaseCalls = 0;
		const coinbaseMissingAddr = await startFieldPoolOnramp(
			{
				ONRAMP_PROVIDER: 'coinbase',
				ONRAMP_API_KEY: 'cb_test_key',
				ONRAMP_NETWORK: 'base-sepolia',
				ONRAMP_API_URL: 'https://onramp.example/sessions'
			},
			{ fieldId: 'field-1', amountUsd: '20.00', coverProcessingFee: false },
			async () => {
				coinbaseCalls += 1;
				return new Response('{}', { status: 200 });
			}
		);
		expect(coinbaseMissingAddr.status).toBe('not_set_up');
		expect(coinbaseCalls).toBe(0);

		const unsafeRedirect = await startFieldPoolOnramp(
			stripeEnv,
			{ fieldId: 'field-1', amountUsd: '20.00', coverProcessingFee: false },
			async () =>
				new Response(JSON.stringify({ id: 'cs_test_bad', url: 'javascript:alert(1)' }), {
					status: 200
				})
		);
		expect(unsafeRedirect.status).toBe('unavailable');
	});
});
