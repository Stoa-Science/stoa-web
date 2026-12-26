// apps/web/scripts/remove-spa-404.mjs
// The staging Worker uses not_found_handling single-page-application, which
// serves index.html for unknown paths. Drop 404.html so it cannot be selected
// as a not-found page.
import { rm } from 'node:fs/promises';

await rm(new URL('../build/404.html', import.meta.url), { force: true });
