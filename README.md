# Stoa web

The web app for [Stoa](https://stoa.science), the open porch for public science. `apps/web` is a SvelteKit SPA served as Cloudflare Workers static assets, and it ships as an installable PWA. Product and architecture specifications are in `docs/`.

License: GNU AGPLv3 or later. See `LICENSE`.

The shared packages `@stoa/types`, `@stoa/ui`, and `@stoa/fiat` come from Stoa-Science/stoa-shared as git dependencies pinned to a tag. While `Stoa-Science/stoa-shared` is private, local `pnpm install` needs Git read access to that repository and CI needs the repository secret `STOA_SHARED_READ_TOKEN` (fine-grained token with `Contents: read` on `Stoa-Science/stoa-shared`).

## First run

```sh
pnpm install
cp apps/web/.env.example apps/web/.env
pnpm dev
```

Set `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` in `apps/web/.env` from the local Supabase stack in Stoa-Science/stoa-supabase. Do not put the service role key in the web app. The porch is at `http://127.0.0.1:5173`.

## Checks

```sh
pnpm --filter @stoa/web check
pnpm --filter @stoa/web lint
pnpm test:unit
pnpm audit --audit-level moderate
pnpm test:e2e
pnpm --filter @stoa/web build
```

`pnpm test:e2e` needs the local Supabase stack (resolved from `STOA_SUPABASE_DIR`, defaulting to `../stoa-supabase`). The OSF webhook test reads `OSF_WEBHOOK_SECRET` and `HEARTBEAT_SIGNING_SECRET` from the environment first, then from the file named by `STOA_FUNCTIONS_ENV_FILE`, or from `../stoa-supabase/supabase/functions/.env` in a sibling stoa-supabase checkout. The static build writes `apps/web/build/index.html` and removes `404.html` so the SPA fallback works.

## Security

Report vulnerabilities in private. See `SECURITY.md`.
