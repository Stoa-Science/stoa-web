// apps/web/src/lib/format.ts

const usdFormatter = new Intl.NumberFormat('en-US', {
	style: 'currency',
	currency: 'USD',
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
});
const mediumDateFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

/**
 * Dollars for the project page, gifts, and supporter list.
 * Thousands separators, cents rounding, and a real minus sign for negatives.
 */
export function formatUsdNumber(amount: number | string): string {
	const value = typeof amount === 'number' ? amount : Number(amount.trim());
	if (!Number.isFinite(value)) return usdFormatter.format(0);
	return usdFormatter.format(value);
}

export function formatMediumDate(iso: string): string {
	return mediumDateFormatter.format(new Date(iso));
}
