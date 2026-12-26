// apps/web/playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e',
	reporter: [['json', { outputFile: 'playwright-report/report.json' }], ['line']],
	use: {
		baseURL: 'http://127.0.0.1:4173'
	},
	webServer: {
		command: 'pnpm exec vite dev --host 127.0.0.1 --port 4173 --strictPort',
		url: 'http://127.0.0.1:4173',
		reuseExistingServer: true,
		timeout: 120_000
	}
});
