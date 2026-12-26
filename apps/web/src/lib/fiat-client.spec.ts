// apps/web/src/lib/fiat-client.spec.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSessionMock = vi.fn();

vi.mock('$app/env/public', () => ({
	PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
	PUBLIC_SUPABASE_ANON_KEY: 'anon-test-key'
}));

vi.mock('#lib/supabase.ts', () => ({
	supabaseConfigured: true,
	supabaseUrl: 'https://example.supabase.co',
	supabase: {
		auth: {
			getSession: (...args: unknown[]) => getSessionMock(...args)
		}
	}
}));

import {
	readFiatStatus,
	readPayoutAccountStatus,
	startGift,
	startPayoutOnboarding
} from '#lib/fiat.ts';

beforeEach(() => {
	getSessionMock.mockReset();
	getSessionMock.mockResolvedValue({
		data: { session: { access_token: 'jwt-donor-token' } }
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('readFiatStatus', () => {
	it('returns parsed ready flags and falls back to not_set_up on HTTP or network errors', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ onramp: 'ready', paymaster: 'not_set_up' }), { status: 200 })
			)
			.mockResolvedValueOnce(new Response('error', { status: 503 }))
			.mockRejectedValueOnce(new Error('offline'));
		vi.spyOn(console, 'error').mockImplementation(() => undefined);

		expect(await readFiatStatus()).toEqual({ onramp: 'ready', paymaster: 'not_set_up' });
		expect(await readFiatStatus()).toEqual({ onramp: 'not_set_up', paymaster: 'not_set_up' });
		expect(await readFiatStatus()).toEqual({ onramp: 'not_set_up', paymaster: 'not_set_up' });
	});
});

describe('startGift', () => {
	const giftInput = {
		projectId: '11111111-1111-4111-8111-111111111111',
		amountUsd: '25.00',
		coverProcessingFee: true,
		showName: false
	};

	it('requires a signed-in session before calling fiat-onramp', async () => {
		getSessionMock.mockResolvedValueOnce({ data: { session: null } });
		const fetchSpy = vi.spyOn(globalThis, 'fetch');

		expect(await startGift(giftInput)).toEqual({ status: 'sign_in' });
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('maps provider errors, accepts safe redirect URLs, and rejects unsafe redirect schemes', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: 'not_set_up' }), { status: 503 })
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: 'test_mode_only' }), { status: 400 })
			)
			.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'refused' }), { status: 400 }))
			.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'not_open' }), { status: 409 }))
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: 'ready',
						redirectUrl: 'https://checkout.stripe.com/c/pay/cs_test_1'
					}),
					{ status: 200 }
				)
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: 'ready', redirectUrl: 'javascript:alert(1)' }), {
					status: 200
				})
			);

		expect(await startGift(giftInput)).toEqual({ status: 'not_set_up' });
		expect(await startGift(giftInput)).toEqual({ status: 'test_mode_only' });
		expect(await startGift(giftInput)).toEqual({ status: 'refused' });
		expect(await startGift(giftInput)).toEqual({ status: 'not_open' });
		expect(await startGift(giftInput)).toEqual({
			status: 'ready',
			redirectUrl: 'https://checkout.stripe.com/c/pay/cs_test_1'
		});
		expect(await startGift(giftInput)).toEqual({ status: 'error' });
	});
});

describe('payout account client', () => {
	it('maps stripe-connect GET statuses cleanly', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'ready' }), { status: 200 }))
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: 'pending', detailsSubmitted: true }), { status: 200 })
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: 'not_connected' }), { status: 200 })
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: 'not_researcher' }), { status: 200 })
			)
			.mockResolvedValueOnce(new Response('down', { status: 500 }));

		expect(await readPayoutAccountStatus()).toEqual({ status: 'ready' });
		expect(await readPayoutAccountStatus()).toEqual({ status: 'pending', detailsSubmitted: true });
		expect(await readPayoutAccountStatus()).toEqual({ status: 'not_connected' });
		expect(await readPayoutAccountStatus()).toEqual({ status: 'not_researcher' });
		expect(await readPayoutAccountStatus()).toEqual({ status: 'not_set_up' });
	});

	it('maps stripe-connect POST flows, errors, and unsafe redirect rejection', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(new Response('', { status: 503 }))
			.mockResolvedValueOnce(new Response('', { status: 401 }))
			.mockResolvedValueOnce(new Response('', { status: 403 }))
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: 'test_mode_only' }), { status: 400 })
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: 'ready',
						flow: 'dashboard',
						redirectUrl: 'https://connect.stripe.com/express/test'
					}),
					{ status: 200 }
				)
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: 'ready',
						flow: 'onboarding',
						redirectUrl: 'javascript:alert(1)'
					}),
					{ status: 200 }
				)
			);

		expect(await startPayoutOnboarding()).toEqual({ status: 'not_set_up' });
		expect(await startPayoutOnboarding()).toEqual({ status: 'sign_in' });
		expect(await startPayoutOnboarding()).toEqual({ status: 'not_researcher' });
		expect(await startPayoutOnboarding()).toEqual({ status: 'test_mode_only' });
		expect(await startPayoutOnboarding()).toEqual({
			status: 'ready',
			flow: 'dashboard',
			redirectUrl: 'https://connect.stripe.com/express/test'
		});
		expect(await startPayoutOnboarding()).toEqual({ status: 'error' });
	});
});
