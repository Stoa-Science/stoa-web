// apps/web/src/lib/languages.spec.ts
import { describe, expect, it } from 'vitest';
import { isLanguageCode } from '@stoa/types';
import {
	DEFAULT_LANGUAGE_CODE,
	LANGUAGE_OPTIONS,
	languageLabel,
	normalizeLanguageCode
} from '#lib/languages.ts';

describe('languages', () => {
	it('keeps English first and uses unique valid ISO 639-1 codes', () => {
		expect(DEFAULT_LANGUAGE_CODE).toBe('en');
		expect(LANGUAGE_OPTIONS[0]).toEqual({ code: 'en', label: 'English' });
		const seen = new Set<string>();
		for (const option of LANGUAGE_OPTIONS) {
			expect(isLanguageCode(option.code)).toBe(true);
			expect(option.label.length).toBeGreaterThan(0);
			expect(seen.has(option.code)).toBe(false);
			seen.add(option.code);
		}
	});

	it('normalizes valid two-letter codes and rejects invalid inputs', () => {
		expect(normalizeLanguageCode('EN')).toBe('en');
		expect(normalizeLanguageCode('  Es  ')).toBe('es');
		expect(normalizeLanguageCode('fr')).toBe('fr');
		expect(normalizeLanguageCode('')).toBeNull();
		expect(normalizeLanguageCode('eng')).toBeNull();
		expect(normalizeLanguageCode('e1')).toBeNull();
		expect(normalizeLanguageCode(null)).toBeNull();
		expect(normalizeLanguageCode(42)).toBeNull();
	});

	it('resolves curated English labels, localized names, and safe fallbacks', () => {
		expect(languageLabel('es')).toBe('Spanish');
		expect(languageLabel(' FR ')).toBe('French');
		expect(languageLabel(null)).toBe('English');
		expect(languageLabel('not-a-code')).toBe('English');
		expect(languageLabel('es', 'es').toLowerCase()).toContain('espa');
		expect(languageLabel('ca', 'en').length).toBeGreaterThan(0);
	});
});
