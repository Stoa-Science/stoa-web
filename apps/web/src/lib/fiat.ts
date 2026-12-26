// apps/web/src/lib/fiat.ts
import { PUBLIC_SUPABASE_ANON_KEY } from '$app/env/public';
import type { FacadeStatus } from '@stoa/fiat';
import { isSafeHttpUrl } from '@stoa/types';
import { supabase, supabaseConfigured, supabaseUrl } from '#lib/supabase.ts';

const notSetUp: FacadeStatus = { onramp: 'not_set_up', paymaster: 'not_set_up' };

/** Porch status. A missing function or a network error is "not set up", not a crash. */
export async function readFiatStatus(): Promise<FacadeStatus> {
	if (!supabaseConfigured) return notSetUp;
	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/fiat-status`, {
			headers: {
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${PUBLIC_SUPABASE_ANON_KEY}`
			}
		});
		if (!response.ok) return notSetUp;
		const body = (await response.json()) as Partial<FacadeStatus>;
		return {
			onramp: body.onramp === 'ready' ? 'ready' : 'not_set_up',
			paymaster: body.paymaster === 'ready' ? 'ready' : 'not_set_up'
		};
	} catch (error) {
		console.error(error);
		return notSetUp;
	}
}

export type GiftResult =
	| { status: 'ready'; redirectUrl: string }
	| { status: 'not_set_up' }
	| { status: 'test_mode_only' }
	| { status: 'refused' }
	| { status: 'not_open' }
	| { status: 'sign_in' }
	| { status: 'error' };

export async function startGift(input: {
	projectId: string;
	amountUsd: string;
	coverProcessingFee: boolean;
	showName: boolean;
}): Promise<GiftResult> {
	if (!supabase || !supabaseConfigured) return { status: 'not_set_up' };
	const { data } = await supabase.auth.getSession();
	const token = data.session?.access_token;
	if (!token) return { status: 'sign_in' };
	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/fiat-onramp`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token}`
			},
			body: JSON.stringify({
				project_id: input.projectId,
				amount_usd: input.amountUsd,
				cover_processing_fee: input.coverProcessingFee,
				show_name: input.showName
			})
		});
		if (response.status === 404 || response.status === 503) return { status: 'not_set_up' };
		const body = (await response.json().catch(() => null)) as {
			status?: string;
			redirectUrl?: string;
		} | null;
		if (body?.status === 'not_set_up') return { status: 'not_set_up' };
		if (body?.status === 'test_mode_only') return { status: 'test_mode_only' };
		if (body?.status === 'refused') return { status: 'refused' };
		if (body?.status === 'not_open') return { status: 'not_open' };
		if (body?.status === 'ready' && isSafeHttpUrl(body.redirectUrl)) {
			return { status: 'ready', redirectUrl: body.redirectUrl };
		}
		return { status: 'error' };
	} catch (error) {
		console.error(error);
		return { status: 'not_set_up' };
	}
}

export type PayoutAccountStatus =
	| { status: 'not_set_up' }
	| { status: 'not_researcher' }
	| { status: 'not_connected' }
	| { status: 'pending'; detailsSubmitted: boolean }
	| { status: 'ready' };

export type PayoutOnboardingResult =
	| { status: 'ready'; flow: 'onboarding' | 'dashboard'; redirectUrl: string }
	| { status: 'not_set_up' }
	| { status: 'test_mode_only' }
	| { status: 'not_researcher' }
	| { status: 'sign_in' }
	| { status: 'error' };

export async function readPayoutAccountStatus(): Promise<PayoutAccountStatus> {
	if (!supabase || !supabaseConfigured) return { status: 'not_set_up' };
	const { data } = await supabase.auth.getSession();
	const token = data.session?.access_token;
	if (!token) return { status: 'not_set_up' };
	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/stripe-connect`, {
			method: 'GET',
			headers: {
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token}`
			}
		});
		if (!response.ok) return { status: 'not_set_up' };
		const body = (await response.json().catch(() => null)) as {
			status?: string;
			detailsSubmitted?: boolean;
		} | null;
		if (body?.status === 'ready') return { status: 'ready' };
		if (body?.status === 'pending') {
			return { status: 'pending', detailsSubmitted: body.detailsSubmitted === true };
		}
		if (body?.status === 'not_connected') return { status: 'not_connected' };
		if (body?.status === 'not_researcher') return { status: 'not_researcher' };
		return { status: 'not_set_up' };
	} catch (error) {
		console.error(error);
		return { status: 'not_set_up' };
	}
}

export async function startPayoutOnboarding(): Promise<PayoutOnboardingResult> {
	if (!supabase || !supabaseConfigured) return { status: 'not_set_up' };
	const { data } = await supabase.auth.getSession();
	const token = data.session?.access_token;
	if (!token) return { status: 'sign_in' };
	try {
		const response = await fetch(`${supabaseUrl}/functions/v1/stripe-connect`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				authorization: `Bearer ${token}`
			}
		});
		if (response.status === 404 || response.status === 503) return { status: 'not_set_up' };
		if (response.status === 401) return { status: 'sign_in' };
		if (response.status === 403) return { status: 'not_researcher' };
		const body = (await response.json().catch(() => null)) as {
			status?: string;
			flow?: string;
			redirectUrl?: string;
		} | null;
		if (body?.status === 'not_set_up') return { status: 'not_set_up' };
		if (body?.status === 'test_mode_only') return { status: 'test_mode_only' };
		if (body?.status === 'not_researcher') return { status: 'not_researcher' };
		if (body?.status === 'ready' && isSafeHttpUrl(body.redirectUrl)) {
			return {
				status: 'ready',
				flow: body.flow === 'dashboard' ? 'dashboard' : 'onboarding',
				redirectUrl: body.redirectUrl
			};
		}
		return { status: 'error' };
	} catch (error) {
		console.error(error);
		return { status: 'not_set_up' };
	}
}
