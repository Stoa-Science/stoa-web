// apps/web/src/lib/i18n.ts

export type UiLocale = 'en' | 'es' | 'fr';

export interface UiLocaleOption {
	code: UiLocale;
	nativeLabel: string;
}

/** Supported Stoa web interface locales with native endonyms for the switcher. */
export const SUPPORTED_UI_LOCALES: readonly UiLocaleOption[] = [
	{ code: 'en', nativeLabel: 'English' },
	{ code: 'es', nativeLabel: 'Español' },
	{ code: 'fr', nativeLabel: 'Français' }
];

const UI_LOCALE_SET = new Set<string>(SUPPORTED_UI_LOCALES.map((option) => option.code));

/** Type guard for supported Paraglide UI locales. */
export function isUiLocale(value: unknown): value is UiLocale {
	return typeof value === 'string' && UI_LOCALE_SET.has(value);
}
