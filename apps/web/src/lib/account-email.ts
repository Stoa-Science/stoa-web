// apps/web/src/lib/account-email.ts
export type AccountEmailErrorKind = 'in_use' | 'rate_limited' | 'invalid' | 'generic';

/** Case-insensitive comparison so re-submitting the current email is treated as a no-op. */
export function isSameAccountEmail(current: string | null | undefined, candidate: string): boolean {
	const left = current?.trim().toLowerCase() ?? '';
	const right = candidate.trim().toLowerCase();
	return left.length > 0 && left === right;
}

/** Map Supabase Auth email-update errors onto stable UI message keys without leaking raw text. */
export function classifyEmailUpdateError(caught: unknown): AccountEmailErrorKind {
	if (!caught || typeof caught !== 'object') return 'generic';
	const record = caught as { code?: unknown; status?: unknown; message?: unknown };
	const code = typeof record.code === 'string' ? record.code.toLowerCase() : '';
	const status = typeof record.status === 'number' ? record.status : null;
	const message = typeof record.message === 'string' ? record.message.toLowerCase() : '';

	if (
		code === 'email_exists' ||
		code === 'user_already_exists' ||
		message.includes('already been registered') ||
		message.includes('already exists')
	) {
		return 'in_use';
	}
	if (
		code === 'over_email_send_rate_limit' ||
		status === 429 ||
		message.includes('rate limit') ||
		message.includes('once every')
	) {
		return 'rate_limited';
	}
	if (
		code === 'email_address_invalid' ||
		code === 'validation_failed' ||
		message.includes('invalid email') ||
		message.includes('unable to validate email')
	) {
		return 'invalid';
	}
	return 'generic';
}
