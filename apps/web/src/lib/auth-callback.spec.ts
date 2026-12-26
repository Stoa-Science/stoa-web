// apps/web/src/lib/auth-callback.spec.ts
import { describe, expect, it, vi } from 'vitest';
import { type AuthSessionLike, SharedAuthStore, type SupabaseAuthLike } from '@stoa/ui';

function makeClient() {
	return {
		auth: {
			getSession: vi.fn(async () => ({ data: { session: null as AuthSessionLike | null } })),
			signInWithOAuth: vi.fn(async () => ({
				data: { url: 'https://example.supabase.co/auth/v1/authorize?provider=custom:orcid' },
				error: null
			})),
			signInWithOtp: vi.fn(async () => ({ error: null })),
			updateUser: vi.fn(async () => ({
				data: { user: { id: 'u-1', email: '', new_email: 'researcher@example.org' } },
				error: null
			})),
			exchangeCodeForSession: vi.fn(async () => ({ error: null })),
			verifyOtp: vi.fn(async () => ({ error: null }))
		},
		rpc: vi.fn(),
		from: vi.fn()
	};
}

function makeStore() {
	const client = makeClient();
	const store = new SharedAuthStore<AuthSessionLike>(
		client as unknown as SupabaseAuthLike<AuthSessionLike>,
		true
	);
	return { store, client };
}

describe('SharedAuthStore.completeCallback', () => {
	it('throws the OAuth error_description and skips the code exchange', async () => {
		const { store, client } = makeStore();
		const url = {
			searchParams: new URLSearchParams('error=server_error&error_description=No+email')
		};
		await expect(store.completeCallback(url)).rejects.toThrow('No email');
		expect(client.auth.exchangeCodeForSession).not.toHaveBeenCalled();
		expect(client.auth.verifyOtp).not.toHaveBeenCalled();
	});

	it('throws a hash-only error before any exchange', async () => {
		const { store, client } = makeStore();
		const url = { searchParams: new URLSearchParams(), hash: '#error=access_denied' };
		await expect(store.completeCallback(url)).rejects.toThrow('access_denied');
		expect(client.auth.exchangeCodeForSession).not.toHaveBeenCalled();
	});

	it('exchanges a pkce code for a session', async () => {
		const { store, client } = makeStore();
		const url = { searchParams: new URLSearchParams('code=pkce-123') };
		await store.completeCallback(url);
		expect(client.auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('pkce-123');
		expect(client.auth.verifyOtp).not.toHaveBeenCalled();
	});

	it('forwards sb_flow_id when present in callback params', async () => {
		const { store, client } = makeStore();
		const url = { searchParams: new URLSearchParams('code=pkce-456&sb_flow_id=flow-7') };
		await store.completeCallback(url);
		expect(client.auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('pkce-456', {
			flowId: 'flow-7'
		});
	});

	it('rejects an invalid OTP type when token_hash is supplied', async () => {
		const { store, client } = makeStore();
		const url = { searchParams: new URLSearchParams('token_hash=abc&type=unknown') };
		await expect(store.completeCallback(url)).rejects.toThrow('invalid-otp-type');
		expect(client.auth.verifyOtp).not.toHaveBeenCalled();
	});

	it('returns the authorize URL without browser redirect for desktop OAuth', async () => {
		const { store, client } = makeStore();
		const url = await store.beginOAuthSignIn(
			'custom:orcid',
			'http://127.0.0.1:41234/auth/callback'
		);
		expect(url).toBe('https://example.supabase.co/auth/v1/authorize?provider=custom:orcid');
		expect(client.auth.signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
			provider: 'custom:orcid',
			options: {
				redirectTo: 'http://127.0.0.1:41234/auth/callback',
				scopes: 'openid',
				skipBrowserRedirect: true
			}
		});
	});

	it('forwards custom redirectTo when sending a desktop email sign-in link', async () => {
		const { store, client } = makeStore();
		await store.sendEmailLink('researcher@example.org', 'http://127.0.0.1:41234/auth/callback');
		expect(client.auth.signInWithOtp).toHaveBeenCalledExactlyOnceWith({
			email: 'researcher@example.org',
			options: { emailRedirectTo: 'http://127.0.0.1:41234/auth/callback' }
		});
	});

	it('requests email verification via updateUser and returns confirm_sent when new_email is pending', async () => {
		const { store, client } = makeStore();
		const outcome = await store.updateEmail(
			'  researcher@example.org  ',
			'https://staging.example.test/auth/callback'
		);
		expect(outcome).toBe('confirm_sent');
		expect(client.auth.updateUser).toHaveBeenCalledExactlyOnceWith(
			{ email: 'researcher@example.org' },
			{ emailRedirectTo: 'https://staging.example.test/auth/callback' }
		);
		expect(client.auth.getSession).not.toHaveBeenCalled();
	});

	it('refreshes session and returns updated when updateUser applies email immediately', async () => {
		const { store, client } = makeStore();
		const updatedSession = { user: { id: 'u-1', email: 'researcher@example.org' } };
		store.session = { user: { id: 'u-1' } };
		client.auth.updateUser.mockResolvedValueOnce({
			data: { user: { id: 'u-1', email: 'researcher@example.org', new_email: '' } },
			error: null
		});
		client.auth.getSession.mockResolvedValueOnce({ data: { session: updatedSession } });

		const outcome = await store.updateEmail(
			'researcher@example.org',
			'https://staging.example.test/auth/callback'
		);
		expect(outcome).toBe('updated');
		expect(store.session).toEqual(updatedSession);
	});

	it('rejects empty email addresses before calling updateUser', async () => {
		const { store, client } = makeStore();
		await expect(
			store.updateEmail('   ', 'https://staging.example.test/auth/callback')
		).rejects.toThrow('missing-email');
		expect(client.auth.updateUser).not.toHaveBeenCalled();
	});
});
