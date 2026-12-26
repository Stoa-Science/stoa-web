// apps/web/src/lib/mfa.spec.ts
import { describe, expect, it } from 'vitest';
import {
	decodeJwtPayload,
	isProtectedRoute,
	sessionRequiresMfa,
	MAX_TOTP_FACTORS,
	nextTotpFriendlyName,
	validateDesktopRedirect,
	validatePasswordStrength
} from '#lib/mfa.ts';

function toBase64Url(value: string): string {
	return btoa(value).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function makeJwt(payload: unknown): string {
	const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
	const body = toBase64Url(JSON.stringify(payload));
	return `${header}.${body}.signature`;
}

function sessionWith(payload: Record<string, unknown>) {
	return { access_token: makeJwt(payload) };
}

describe('decodeJwtPayload', () => {
	it('decodes the payload of a well-formed token', () => {
		const payload = decodeJwtPayload(makeJwt({ amr: ['password'], aal: 'aal1' }));
		expect(payload).not.toBeNull();
		expect(payload?.amr).toEqual(['password']);
		expect(payload?.aal).toBe('aal1');
	});

	it('returns null for malformed tokens and never throws', () => {
		expect(decodeJwtPayload('')).toBeNull();
		expect(decodeJwtPayload('not-a-jwt')).toBeNull();
		expect(decodeJwtPayload('only.two')).toBeNull();
		expect(decodeJwtPayload('a.b.c.d')).toBeNull();
		expect(decodeJwtPayload('header.!!!not-base64!!!.sig')).toBeNull();
	});

	it('returns null when the payload is not a JSON object', () => {
		expect(decodeJwtPayload(makeJwt(['password']))).toBeNull();
		expect(decodeJwtPayload(makeJwt('plain-string'))).toBeNull();
	});
});

describe('sessionRequiresMfa', () => {
	it('requires MFA for email password sessions at aal1', () => {
		expect(sessionRequiresMfa(sessionWith({ amr: ['password'], aal: 'aal1' }))).toBe(true);
	});

	it('requires MFA for email OTP and magic link sessions', () => {
		expect(sessionRequiresMfa(sessionWith({ amr: ['otp'], aal: 'aal1' }))).toBe(true);
		expect(sessionRequiresMfa(sessionWith({ amr: ['magiclink'] }))).toBe(true);
		expect(sessionRequiresMfa(sessionWith({ amr: ['recovery'] }))).toBe(true);
	});

	it('does not require MFA once the session reached aal2', () => {
		expect(sessionRequiresMfa(sessionWith({ amr: ['password', 'mfa/totp'], aal: 'aal2' }))).toBe(
			false
		);
	});

	it('does not require MFA for OAuth sessions', () => {
		for (const provider of ['custom:orcid', 'github', 'google', 'azure']) {
			expect(
				sessionRequiresMfa(
					sessionWith({
						amr: ['oauth'],
						aal: 'aal1',
						app_metadata: { provider, providers: [provider] }
					})
				)
			).toBe(false);
		}
	});

	it('does not require MFA for a linked email+oauth account signing in via oauth', () => {
		expect(
			sessionRequiresMfa(
				sessionWith({
					amr: ['oauth'],
					aal: 'aal1',
					app_metadata: { provider: 'email', providers: ['email', 'github'] }
				})
			)
		).toBe(false);
	});

	it('treats an email-only account without amr claims as email', () => {
		expect(
			sessionRequiresMfa(sessionWith({ app_metadata: { provider: 'email', providers: ['email'] } }))
		).toBe(true);
	});

	it('does not gate an email account that also lists an oauth provider', () => {
		expect(
			sessionRequiresMfa(
				sessionWith({ app_metadata: { provider: 'email', providers: ['email', 'github'] } })
			)
		).toBe(false);
	});

	it('returns false for missing sessions, tokens, and undecodable payloads', () => {
		expect(sessionRequiresMfa(null)).toBe(false);
		expect(sessionRequiresMfa(undefined)).toBe(false);
		expect(sessionRequiresMfa({})).toBe(false);
		expect(sessionRequiresMfa({ access_token: null })).toBe(false);
		expect(sessionRequiresMfa({ access_token: 'garbage' })).toBe(false);
	});
});

describe('isProtectedRoute', () => {
	it('protects the gated routes and their subpaths', () => {
		expect(isProtectedRoute('/dashboard')).toBe(true);
		expect(isProtectedRoute('/dashboard/')).toBe(true);
		expect(isProtectedRoute('/dashboard/projects')).toBe(true);
		expect(isProtectedRoute('/projects/new')).toBe(true);
		expect(isProtectedRoute('/projects/new/abc-123')).toBe(true);
		expect(isProtectedRoute('/workspace')).toBe(true);
		expect(isProtectedRoute('/workspace/42/edit')).toBe(true);
		expect(isProtectedRoute('/moderation')).toBe(true);
		expect(isProtectedRoute('/moderation/queue')).toBe(true);
	});

	it('never protects public porch routes', () => {
		expect(isProtectedRoute('/')).toBe(false);
		expect(isProtectedRoute('/explore')).toBe(false);
		expect(isProtectedRoute('/pools')).toBe(false);
		expect(isProtectedRoute('/sign-in')).toBe(false);
		expect(isProtectedRoute('/auth/mfa')).toBe(false);
		expect(isProtectedRoute('/legal/privacy')).toBe(false);
		expect(isProtectedRoute('/p/abc-123')).toBe(false);
		expect(isProtectedRoute('/projects')).toBe(false);
		expect(isProtectedRoute('/projects/other')).toBe(false);
		expect(isProtectedRoute('/dashboardish')).toBe(false);
		expect(isProtectedRoute('/projects/new-foo')).toBe(false);
	});
});

describe('validatePasswordStrength', () => {
	it('accepts a 12 character password with all required classes', () => {
		const result = validatePasswordStrength('Abcdef1234!x');
		expect(result).toEqual({
			valid: true,
			minLength: true,
			hasLower: true,
			hasUpper: true,
			hasDigit: true,
			hasSymbol: true
		});
	});

	it('accepts longer passwords with all required classes', () => {
		expect(validatePasswordStrength('Sup3r!SecurePassphrase').valid).toBe(true);
	});

	it('rejects passwords shorter than 12 characters', () => {
		const result = validatePasswordStrength('Abc1!xyz');
		expect(result.minLength).toBe(false);
		expect(result.valid).toBe(false);
	});

	it('reports each missing character class separately', () => {
		expect(validatePasswordStrength('Abcdef123456')).toMatchObject({
			hasSymbol: false,
			valid: false
		});
		expect(validatePasswordStrength('Abcdefghijkl')).toMatchObject({
			hasDigit: false,
			valid: false
		});
		expect(validatePasswordStrength('abcdef1234!x')).toMatchObject({
			hasUpper: false,
			valid: false
		});
		expect(validatePasswordStrength('ABCDEF1234!X')).toMatchObject({
			hasLower: false,
			valid: false
		});
	});

	it('rejects the empty password', () => {
		const result = validatePasswordStrength('');
		expect(result.valid).toBe(false);
		expect(result.minLength).toBe(false);
	});
});
describe('sessionRequiresMfa with GoTrue object-shaped amr claims', () => {
	function fakeJwt(payload: Record<string, unknown>): string {
		const b64 = btoa(JSON.stringify(payload))
			.replace(/\+/g, '-')
			.replace(/\//g, '_')
			.replace(/=+$/, '');
		return 'eyJhbGciOiJIUzI1NiJ9.' + b64 + '.sig';
	}

	it('requires MFA for email password session with object amr at aal1', () => {
		const token = fakeJwt({
			aal: 'aal1',
			amr: [{ method: 'password', timestamp: 1700000000 }],
			app_metadata: { provider: 'email', providers: ['email'] }
		});
		expect(sessionRequiresMfa({ access_token: token })).toBe(true);
	});

	it('allows email session once aal2 is reached with object amr', () => {
		const token = fakeJwt({
			aal: 'aal2',
			amr: [
				{ method: 'password', timestamp: 1700000000 },
				{ method: 'totp', timestamp: 1700000010 }
			],
			app_metadata: { provider: 'email', providers: ['email'] }
		});
		expect(sessionRequiresMfa({ access_token: token })).toBe(false);
	});

	it('does not require MFA for OAuth session with object amr at aal1', () => {
		const token = fakeJwt({
			aal: 'aal1',
			amr: [{ method: 'oauth', timestamp: 1700000000 }],
			app_metadata: { provider: 'custom:orcid', providers: ['email', 'custom:orcid'] }
		});
		expect(sessionRequiresMfa({ access_token: token })).toBe(false);
	});
});

describe('nextTotpFriendlyName', () => {
	it('labels the first factor Primary Authenticator', () => {
		expect(nextTotpFriendlyName([])).toBe('Primary Authenticator');
	});

	it('labels the second factor Backup Authenticator and numbers further backups', () => {
		expect(nextTotpFriendlyName([{ friendly_name: 'Primary Authenticator' }])).toBe(
			'Backup Authenticator'
		);
		expect(
			nextTotpFriendlyName([
				{ friendly_name: 'Primary Authenticator' },
				{ friendly_name: 'Backup Authenticator' }
			])
		).toBe('Backup Authenticator 2');
		expect(MAX_TOTP_FACTORS).toBe(5);
	});
});

describe('validateDesktopRedirect', () => {
	const validState = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';

	it('accepts valid 127.0.0.1 loopback callback URLs and state', () => {
		expect(validateDesktopRedirect('http://127.0.0.1:43210/auth/callback', validState)).toEqual({
			redirectUrl: 'http://127.0.0.1:43210/auth/callback',
			state: validState
		});
	});

	it('rejects non-loopback hosts, bad ports, extra query/hash, or short state', () => {
		expect(validateDesktopRedirect('https://evil.example/auth/callback', validState)).toBeNull();
		expect(validateDesktopRedirect('http://localhost:43210/auth/callback', validState)).toBeNull();
		expect(validateDesktopRedirect('http://127.0.0.1:80/auth/callback', validState)).toBeNull();
		expect(validateDesktopRedirect('http://127.0.0.1:43210/other', validState)).toBeNull();
		expect(
			validateDesktopRedirect('http://127.0.0.1:43210/auth/callback?x=1', validState)
		).toBeNull();
		expect(
			validateDesktopRedirect('http://127.0.0.1:43210/auth/callback#frag', validState)
		).toBeNull();
		expect(validateDesktopRedirect('http://127.0.0.1:43210/auth/callback', 'short')).toBeNull();
		expect(validateDesktopRedirect(null, validState)).toBeNull();
	});
});
