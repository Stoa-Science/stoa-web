// apps/web/src/lib/format.spec.ts
import { describe, expect, it } from 'vitest';
import { formatUsdNumber } from './format.ts';

describe('formatUsdNumber', () => {
	it('groups thousands, rounds to cents, and keeps a negative amount', () => {
		expect(formatUsdNumber(1234.5)).toBe('$1,234.50');
		expect(formatUsdNumber('1234.5')).toBe('$1,234.50');
		expect(formatUsdNumber(12.345678)).toBe('$12.35');
		expect(formatUsdNumber('12.345678')).toBe('$12.35');
		expect(formatUsdNumber(-5)).toBe('-$5.00');
		expect(formatUsdNumber('-5.00')).toBe('-$5.00');
		expect(formatUsdNumber(0)).toBe('$0.00');
	});
});
