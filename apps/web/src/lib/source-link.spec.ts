// apps/web/src/lib/source-link.spec.ts
import { describe, expect, it } from 'vitest';
import { resolveSourceUrl } from '#lib/source-link.ts';

describe('resolveSourceUrl', () => {
	it('returns null when unset or blank so private deployments stay quiet', () => {
		expect(resolveSourceUrl(undefined)).toBeNull();
		expect(resolveSourceUrl(null)).toBeNull();
		expect(resolveSourceUrl('')).toBeNull();
		expect(resolveSourceUrl('   \t  ')).toBeNull();
	});

	it('accepts safe https and loopback http URLs after trimming', () => {
		expect(resolveSourceUrl('https://github.com/example-org/stoa-web')).toBe(
			'https://github.com/example-org/stoa-web'
		);
		expect(resolveSourceUrl('  https://code.example.org/stoa  ')).toBe(
			'https://code.example.org/stoa'
		);
		expect(resolveSourceUrl('http://127.0.0.1:3000/stoa')).toBe('http://127.0.0.1:3000/stoa');
		expect(resolveSourceUrl('http://localhost:3000/stoa')).toBe('http://localhost:3000/stoa');
	});

	it('rejects insecure non-loopback http, embedded credentials, control chars, and unsafe schemes', () => {
		expect(resolveSourceUrl('http://example.org/stoa')).toBeNull();
		expect(resolveSourceUrl('https://user:pass@example.org/stoa')).toBeNull();
		expect(resolveSourceUrl('javascript:alert(1)')).toBeNull();
		expect(resolveSourceUrl('data:text/html,hi')).toBeNull();
		expect(resolveSourceUrl('file:///etc/passwd')).toBeNull();
		expect(resolveSourceUrl('https://example.org/stoa\nLocation: evil')).toBeNull();
		expect(resolveSourceUrl('not a url')).toBeNull();
	});
});
