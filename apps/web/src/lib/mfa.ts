// apps/web/src/lib/mfa.ts

/**
 * Client-side helpers for the email account MFA gate.
 *
 * Supabase sessions carry the authentication method references (amr) and the
 * authenticator assurance level (aal) inside the access token JWT. Email
 * accounts (password, OTP, magic link, recovery) must reach `aal2` before they
 * can touch protected routes. OAuth sessions (ORCID, GitHub, Google, Azure)
 * are never gated here because they carry their own provider assurance.
 */

/** The subset of JWT claims this module reads. Extra claims are ignored. */
export interface JwtPayload {
	amr?: unknown;
	aal?: unknown;
	app_metadata?: unknown;
	[key: string]: unknown;
}

/** Session shape accepted by {@link sessionRequiresMfa}. Matches Supabase's Session. */
export interface MfaSessionLike {
	access_token?: string | null;
}

/** Per-requirement password strength results for the account form. */
export interface PasswordStrength {
	valid: boolean;
	minLength: boolean;
	hasLower: boolean;
	hasUpper: boolean;
	hasDigit: boolean;
	hasSymbol: boolean;
}

/** Minimum password length required by Stoa email accounts. */
export const PASSWORD_MIN_LENGTH = 12;

/** AMR methods that only appear on email-authenticated Supabase sessions. */
const EMAIL_AMR_METHODS = new Set(['password', 'otp', 'magiclink', 'recovery']);

/** AMR methods that indicate a non-email authentication path. */
const NON_EMAIL_AMR_METHODS = new Set([
	'oauth',
	'saml',
	'sso',
	'webauthn',
	'passkey',
	'totp',
	'mfa',
	'mfa/totp',
	'mfa/phone',
	'mfa/webauthn',
	'mfa/recovery_code',
	'web3',
	'anonymous',
	'oauth_provider/authorization_code'
]);

/** Provider names that count as OAuth sign-in paths in app_metadata. */
const OAUTH_PROVIDER_NAMES = new Set([
	'orcid',
	'github',
	'google',
	'azure',
	'facebook',
	'apple',
	'twitter',
	'x',
	'bitbucket',
	'gitlab',
	'twitch',
	'discord',
	'slack',
	'spotify',
	'linkedin',
	'trello',
	'workos',
	'wordpress',
	'figma',
	'canva',
	'steam',
	'zoom',
	'yahoo',
	'wechat',
	'vk',
	'notion',
	'uphold',
	'live',
	'bob'
]);

/** Routes that require a signed-in session, and their subpaths. */
const PROTECTED_ROUTE_PREFIXES = ['/dashboard', '/projects/new', '/workspace', '/moderation'];

/**
 * Decode the payload segment of a JWT without verifying the signature.
 * Returns null for malformed tokens; never throws.
 */
export function decodeJwtPayload(token: string): JwtPayload | null {
	const parts = token.split('.');
	if (parts.length !== 3) return null;
	try {
		const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
		const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
		const decoded = atob(padded);
		const payload: unknown = JSON.parse(decoded);
		if (payload !== null && typeof payload === 'object' && !Array.isArray(payload)) {
			return payload as JwtPayload;
		}
		return null;
	} catch {
		return null;
	}
}

function isOauthProvider(provider: string): boolean {
	if (provider.startsWith('custom:')) return true;
	return OAUTH_PROVIDER_NAMES.has(provider.toLowerCase());
}

/**
 * True when the session belongs to an email-authenticated account that has not
 * yet completed MFA (aal1 only). OAuth sessions always return false, including
 * accounts that also have a linked email address but signed in through OAuth.
 */
export function sessionRequiresMfa(session: MfaSessionLike | null | undefined): boolean {
	const token = session?.access_token;
	if (typeof token !== 'string' || token.length === 0) return false;

	const payload = decodeJwtPayload(token);
	if (payload === null) return false;
	if (payload.aal === 'aal2') return false;

	const amr = Array.isArray(payload.amr)
		? payload.amr
				.map((entry) => {
					if (typeof entry === 'string') return entry;
					if (entry !== null && typeof entry === 'object' && 'method' in entry) {
						const method = (entry as { method?: unknown }).method;
						return typeof method === 'string' ? method : null;
					}
					return null;
				})
				.filter((method): method is string => method !== null)
		: [];
	const hasEmailAmr = amr.some((method) => EMAIL_AMR_METHODS.has(method));
	const hasNonEmailAmr = amr.some((method) => NON_EMAIL_AMR_METHODS.has(method));

	const metadata =
		payload.app_metadata !== null &&
		typeof payload.app_metadata === 'object' &&
		!Array.isArray(payload.app_metadata)
			? (payload.app_metadata as Record<string, unknown>)
			: {};
	const provider = typeof metadata.provider === 'string' ? metadata.provider : '';
	const providers = Array.isArray(metadata.providers)
		? metadata.providers.filter((name): name is string => typeof name === 'string')
		: [];
	const hasOauthProvider = providers.some(isOauthProvider);

	return hasEmailAmr || (provider === 'email' && !hasNonEmailAmr && !hasOauthProvider);
}

/**
 * True for routes that require an authenticated session: /dashboard,
 * /projects/new, /workspace, /moderation, and any subpath of those. Public
 * porch routes are never protected.
 */
export function isProtectedRoute(pathname: string): boolean {
	const path = pathname.startsWith('/') ? pathname : `/${pathname}`;
	return PROTECTED_ROUTE_PREFIXES.some(
		(prefix) => path === prefix || path.startsWith(`${prefix}/`)
	);
}

/**
 * Check an email account password against the Stoa policy: at least 12
 * characters with lowercase, uppercase, digit, and symbol.
 */
export function validatePasswordStrength(password: string): PasswordStrength {
	const minLength = password.length >= PASSWORD_MIN_LENGTH;
	const hasLower = /[a-z]/.test(password);
	const hasUpper = /[A-Z]/.test(password);
	const hasDigit = /[0-9]/.test(password);
	const hasSymbol = /[^A-Za-z0-9]/.test(password);
	return {
		valid: minLength && hasLower && hasUpper && hasDigit && hasSymbol,
		minLength,
		hasLower,
		hasUpper,
		hasDigit,
		hasSymbol
	};
}
