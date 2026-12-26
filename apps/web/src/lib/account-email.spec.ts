// apps/web/src/lib/account-email.spec.ts
import { describe, expect, it } from 'vitest';
import { classifyEmailUpdateError, isSameAccountEmail } from './account-email.ts';

describe('isSameAccountEmail', () => {
	it('matches emails case-insensitively with surrounding whitespace', () => {
		expect(isSameAccountEmail('Researcher@Example.org', '  researcher@example.org  ')).toBe(true);
	});

	it('returns false when current email is empty or differs', () => {
		expect(isSameAccountEmail('', 'researcher@example.org')).toBe(false);
		expect(isSameAccountEmail(undefined, 'researcher@example.org')).toBe(false);
		expect(isSameAccountEmail('one@example.org', 'two@example.org')).toBe(false);
	});
});

describe('classifyEmailUpdateError', () => {
	it('classifies already-registered email errors', () => {
		expect(classifyEmailUpdateError({ code: 'email_exists' })).toBe('in_use');
		expect(classifyEmailUpdateError({ code: 'user_already_exists' })).toBe('in_use');
		expect(
			classifyEmailUpdateError(new Error('A user with this email has already been registered'))
		).toBe('in_use');
	});

	it('classifies rate limit errors by code, status, or message', () => {
		expect(classifyEmailUpdateError({ code: 'over_email_send_rate_limit' })).toBe('rate_limited');
		expect(classifyEmailUpdateError({ status: 429 })).toBe('rate_limited');
		expect(
			classifyEmailUpdateError(
				new Error('For security purposes, you can only request once every 60 seconds')
			)
		).toBe('rate_limited');
	});

	it('classifies invalid email errors', () => {
		expect(classifyEmailUpdateError({ code: 'email_address_invalid' })).toBe('invalid');
		expect(classifyEmailUpdateError({ code: 'validation_failed' })).toBe('invalid');
		expect(classifyEmailUpdateError(new Error('Unable to validate email address'))).toBe('invalid');
	});

	it('falls back to generic for unknown errors', () => {
		expect(classifyEmailUpdateError(null)).toBe('generic');
		expect(classifyEmailUpdateError(new Error('network down'))).toBe('generic');
	});
});
