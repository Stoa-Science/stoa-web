// apps/web/src/lib/moderation.spec.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyModerationAction, isStaffRole, submitContentReport } from '#lib/moderation.ts';

vi.mock('$app/env/public', () => ({
	PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
	PUBLIC_SUPABASE_ANON_KEY: 'anon-test-key'
}));

vi.mock('#lib/supabase.ts', () => ({
	supabaseConfigured: true,
	supabaseUrl: 'https://example.supabase.co',
	supabase: {
		auth: {
			getSession: vi.fn(async () => ({
				data: { session: { access_token: 'jwt-staff-token' } }
			}))
		}
	}
}));

afterEach(() => {
	vi.restoreAllMocks();
});

describe('moderation role helper', () => {
	it('allows only moderator and admin roles', () => {
		expect(isStaffRole('moderator')).toBe(true);
		expect(isStaffRole('admin')).toBe(true);
		expect(isStaffRole('researcher')).toBe(false);
		expect(isStaffRole('donor')).toBe(false);
		expect(isStaffRole('owner')).toBe(false);
		expect(isStaffRole(null)).toBe(false);
		expect(isStaffRole(undefined)).toBe(false);
	});
});

describe('content report client', () => {
	it('rejects reports shorter than 20 characters before calling fetch', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const result = await submitContentReport({
			project_id: 'aa444444-4444-4444-8444-444444444404',
			category: 'copyright',
			body: 'too short'
		});
		expect(result).toEqual({ status: 'too_short' });
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('maps duplicate and rate-limited server errors cleanly', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ ok: false, error: 'duplicate_report' }), { status: 409 })
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ ok: false, error: 'rate_limited' }), { status: 429 })
			);

		const dup = await submitContentReport({
			project_id: 'aa444444-4444-4444-8444-444444444404',
			category: 'spam',
			body: 'This project repeats the same promotional link across multiple fields.'
		});
		expect(dup).toEqual({ status: 'duplicate' });

		const limited = await submitContentReport({
			project_id: 'aa444444-4444-4444-8444-444444444404',
			category: 'spam',
			body: 'This project repeats the same promotional link across multiple fields.'
		});
		expect(limited).toEqual({ status: 'rate_limited' });
	});
});

describe('moderation action client', () => {
	it('rejects short audit reasons before calling fetch', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const result = await applyModerationAction({
			projectId: 'aa444444-4444-4444-8444-444444444404',
			kind: 'dismiss_report',
			reason: 'short'
		});
		expect(result).toEqual({ status: 'too_short' });
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('returns applied action id when moderate-content succeeds', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
			new Response(
				JSON.stringify({ ok: true, action_id: 'bb555555-5555-4555-8555-555555555505' }),
				{ status: 200 }
			)
		);
		const result = await applyModerationAction({
			projectId: 'aa444444-4444-4444-8444-444444444404',
			artifactId: 'cc666666-6666-4666-8666-666666666606',
			reportId: 'dd777777-7777-4777-8777-777777777707',
			kind: 'takedown',
			reason: 'Verified copyright claim matching published journal PDF.',
			publicNotice: 'Removed pending copyright review.'
		});
		expect(result).toEqual({
			status: 'applied',
			actionId: 'bb555555-5555-4555-8555-555555555505'
		});
	});
});
