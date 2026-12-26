// apps/web/src/lib/i18n.spec.ts
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_UI_LOCALES, isUiLocale } from '#lib/i18n.ts';

const MESSAGES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../messages');
const PLACEHOLDER_REGEX = /\{[A-Za-z0-9_]+\}/g;

function readCatalog(locale: string): Record<string, string> {
	const raw = readFileSync(resolve(MESSAGES_DIR, `${locale}.json`), 'utf8');
	return JSON.parse(raw) as Record<string, string>;
}

function extractPlaceholders(value: string): string[] {
	return [...(value.match(PLACEHOLDER_REGEX) ?? [])].sort();
}

describe('UI locale helpers', () => {
	it('recognizes only configured Paraglide UI locales', () => {
		expect(SUPPORTED_UI_LOCALES.map((item) => item.code)).toEqual(['en', 'es', 'fr']);
		expect(isUiLocale('en')).toBe(true);
		expect(isUiLocale('es')).toBe(true);
		expect(isUiLocale('fr')).toBe(true);
		expect(isUiLocale('de')).toBe(false);
		expect(isUiLocale(null)).toBe(false);
	});
});

describe('Paraglide message catalogs', () => {
	const base = readCatalog('en');
	const baseKeys = Object.keys(base)
		.filter((key) => key !== '$schema')
		.sort();

	for (const locale of ['en', 'es', 'fr'] as const) {
		it(`has complete, placeholder-safe, dash-free messages in ${locale}.json`, () => {
			const catalog = readCatalog(locale);
			const keys = Object.keys(catalog)
				.filter((key) => key !== '$schema')
				.sort();

			expect(keys).toEqual(baseKeys);

			const emptyKeys: string[] = [];
			const mismatchedPlaceholders: string[] = [];
			const dashKeys: string[] = [];

			for (const key of baseKeys) {
				const value = catalog[key];
				if (typeof value !== 'string' || value.trim().length === 0) {
					emptyKeys.push(key);
					continue;
				}
				if (value.includes('\u2014') || value.includes('\u2013')) {
					dashKeys.push(key);
				}
				if (
					JSON.stringify(extractPlaceholders(value)) !==
					JSON.stringify(extractPlaceholders(base[key] ?? ''))
				) {
					mismatchedPlaceholders.push(key);
				}
			}

			expect(emptyKeys).toEqual([]);
			expect(mismatchedPlaceholders).toEqual([]);
			expect(dashKeys).toEqual([]);
		});
	}
});
