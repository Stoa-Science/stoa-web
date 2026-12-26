// apps/web/e2e/pwa.spec.ts
import { expect, test } from '@playwright/test';

interface ManifestIcon {
	src: string;
	sizes: string;
	type: string;
	purpose?: string;
}

interface WebAppManifest {
	name: string;
	short_name: string;
	start_url: string;
	display: string;
	background_color: string;
	theme_color: string;
	icons: ManifestIcon[];
}

test('exposes a valid web app manifest and installable icons', async ({ page, request }) => {
	await page.goto('/');
	await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
		'href',
		'/manifest.webmanifest'
	);
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#09090b');
	await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
		'href',
		'/icons/apple-touch-icon.png'
	);

	const manifestResponse = await request.get('/manifest.webmanifest');
	expect(manifestResponse.status()).toBe(200);
	const manifest = (await manifestResponse.json()) as WebAppManifest;

	expect(manifest.name).toBe('Stoa');
	expect(manifest.short_name).toBe('Stoa');
	expect(manifest.start_url).toBe('/');
	expect(manifest.display).toBe('standalone');
	expect(manifest.background_color).toBe('#09090b');
	expect(manifest.theme_color).toBe('#09090b');

	expect(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'any')).toBe(
		true
	);
	expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any')).toBe(
		true
	);
	expect(
		manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable')
	).toBe(true);

	const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const iconUrls = new Set([
		...manifest.icons.map((icon) => icon.src),
		'/icons/apple-touch-icon.png'
	]);
	for (const url of iconUrls) {
		const res = await request.get(url);
		expect(res.status(), url).toBe(200);
		const body = await res.body();
		expect(body.byteLength, url).toBeGreaterThan(0);
		if (url.endsWith('.png')) {
			expect(body.subarray(0, 8).equals(pngMagic), `${url} PNG header`).toBe(true);
		}
	}
});

test('registers the service worker and reflects offline status', async ({ page, context }) => {
	await page.goto('/');
	await expect(page.getByTestId('home-hero')).toBeVisible();

	const swState = await page.evaluate(async () => {
		const registration = await navigator.serviceWorker.ready;
		return registration.active?.state ?? null;
	});
	expect(swState).toBe('activated');

	await context.setOffline(true);
	await expect(page.getByTestId('pwa-offline')).toBeVisible();

	await context.setOffline(false);
	await expect(page.getByTestId('pwa-offline')).toBeHidden();
});
