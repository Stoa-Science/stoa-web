// apps/web/src/lib/languages.ts
import { isLanguageCode } from '@stoa/types';

/** Default research language when a project has no language code set. */
export const DEFAULT_LANGUAGE_CODE = 'en';

export interface LanguageOption {
	code: string;
	label: string;
}

/**
 * Curated ISO 639-1 scientific languages, with English first as the default.
 * Every code matches `LANGUAGE_CODE_REGEX` (`^[a-z]{2}$`).
 */
export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
	{ code: 'en', label: 'English' },
	{ code: 'es', label: 'Spanish' },
	{ code: 'fr', label: 'French' },
	{ code: 'de', label: 'German' },
	{ code: 'pt', label: 'Portuguese' },
	{ code: 'it', label: 'Italian' },
	{ code: 'nl', label: 'Dutch' },
	{ code: 'sv', label: 'Swedish' },
	{ code: 'nb', label: 'Norwegian' },
	{ code: 'da', label: 'Danish' },
	{ code: 'fi', label: 'Finnish' },
	{ code: 'pl', label: 'Polish' },
	{ code: 'cs', label: 'Czech' },
	{ code: 'el', label: 'Greek' },
	{ code: 'tr', label: 'Turkish' },
	{ code: 'ru', label: 'Russian' },
	{ code: 'uk', label: 'Ukrainian' },
	{ code: 'he', label: 'Hebrew' },
	{ code: 'ar', label: 'Arabic' },
	{ code: 'fa', label: 'Persian' },
	{ code: 'hi', label: 'Hindi' },
	{ code: 'bn', label: 'Bengali' },
	{ code: 'ur', label: 'Urdu' },
	{ code: 'zh', label: 'Chinese' },
	{ code: 'ja', label: 'Japanese' },
	{ code: 'ko', label: 'Korean' },
	{ code: 'id', label: 'Indonesian' },
	{ code: 'vi', label: 'Vietnamese' },
	{ code: 'th', label: 'Thai' },
	{ code: 'sw', label: 'Swahili' }
];

const CURATED_LABELS = new Map<string, string>(
	LANGUAGE_OPTIONS.map((option) => [option.code, option.label])
);
const displayNamesCache = new Map<string, Intl.DisplayNames | null>();

/** Trim, lowercase, and validate a language code. Invalid input returns `null`. */
export function normalizeLanguageCode(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim().toLowerCase();
	return isLanguageCode(trimmed) ? trimmed : null;
}

/** Human-readable display name for an ISO 639-1 language code. */
export function languageLabel(code: string | null | undefined, locale = 'en'): string {
	const normalized = normalizeLanguageCode(code) ?? DEFAULT_LANGUAGE_CODE;
	const curated = CURATED_LABELS.get(normalized);
	if (curated && locale === 'en') return curated;
	const displayNames = getDisplayNames(locale);
	if (displayNames) {
		try {
			const label = displayNames.of(normalized);
			if (typeof label === 'string' && label.length > 0) return label;
		} catch {
			// Fall back to curated or uppercased code.
		}
	}
	return curated ?? normalized.toUpperCase();
}

function getDisplayNames(locale: string): Intl.DisplayNames | null {
	const key = normalizeLanguageCode(locale) ?? DEFAULT_LANGUAGE_CODE;
	if (displayNamesCache.has(key)) return displayNamesCache.get(key) ?? null;
	let resolved: Intl.DisplayNames | null = null;
	if (typeof Intl.DisplayNames === 'function') {
		try {
			resolved = new Intl.DisplayNames([key], { type: 'language' });
		} catch {
			resolved = null;
		}
	}
	displayNamesCache.set(key, resolved);
	return resolved;
}
