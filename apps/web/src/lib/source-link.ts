// apps/web/src/lib/source-link.ts
import { isSafeHttpUrl } from '@stoa/types';

/**
 * Validate an optional public source repository URL for the footer AGPLv3 notice.
 * Returns null when unset (for private staging) or when the URL is not safe.
 */
export function resolveSourceUrl(raw: string | null | undefined): string | null {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (trimmed.length === 0 || /[\r\n]/.test(trimmed)) return null;
	return isSafeHttpUrl(trimmed) ? trimmed : null;
}
