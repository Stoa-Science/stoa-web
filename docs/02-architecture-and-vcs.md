# Technical Architecture, Rust VCS Engine & Tauri Editor

## 1. Repository Layout
Stoa is split across five open-source repositories under `Stoa-Science`, typically checked out side by side locally:

```text
stoa-web/                    # SvelteKit porch SPA + product/architecture docs
├── apps/web/                # Cloudflare Workers static assets + installable PWA
└── docs/                    # Architecture, auth, escrow, and SDLC specifications

stoa-desktop/                # Tauri v2 desktop client + Rust workspace
├── apps/desktop/            # Desktop Svelte UI and Tauri shell
└── crates/
    ├── stoa-vcs-engine/     # Pure-Rust Git (gix) + Git LFS client/server engine
    └── stoa-parser/         # Rust parser for Markdown, Quarto (.Rmd), & JATS XML

stoa-shared/                 # Shared TypeScript packages (pinned via git tags)
└── packages/
    ├── ui/                  # Shared Svelte + TailwindCSS + DaisyUI + Iconify components
    ├── types/               # Shared TS interfaces matching Supabase & Rust
    ├── fiat/                # Split math, onramp, paymaster, and Stripe helpers
    └── porch-bridge/        # Signing, OSF, and activity mail helpers

stoa-supabase/               # PostgreSQL schema, RLS tests, and Edge Functions
├── scripts/                 # Local pgTAP and OAuth registration scripts
└── supabase/
    ├── migrations/
    ├── functions/
    └── tests/

stoa-contracts/              # Foundry project for Base L2 USDC Escrow
├── contracts/               # Solidity sources, tests, and testnet deploy scripts
└── scripts/                 # Local anvil exit-gate scripts
```

## 2. Hidden Git + Git LFS Storage Pipeline
- **VCS Core (`stoa-desktop/crates/stoa-vcs-engine`):** Uses pure-Rust `gix` (`gitoxide`) to initialize repos, compute diffs, sign commits, and walk revision trees natively without external CLI or Python dependencies.
- **Native Git LFS Protocol:** Large binary assets (genomic data, microscopy, model weights) are tracked automatically via `.gitattributes` rules managed by the Rust engine. `stoa-vcs-engine` implements the standard Git LFS Batch API (`POST /objects/batch`) and content-addressable SHA-256 object storage directly on the Stoa Git backend, streaming disk-backed workspace datasets (`LfsStore::put_file`, `publish_revision_entries`) in 64 KiB chunks so multi-gigabyte files never buffer in RAM, ensuring 100% compatibility with standard `git lfs` tooling while abstracting it away for desktop/web users.
- **Web & Desktop Parity:** `@stoa/ui` (`stoa-shared/packages/ui`) houses the split-screen scientific manuscript editor (Markdown/Quarto + live preview + dataset attachment drawer) and `SharedAuthStore`. In `stoa-desktop/apps/desktop`, Tauri v2 invokes `stoa-vcs-engine` over IPC commands (`init_workspace`, `save_snapshot`, `publish_revision`, `sync_lfs_objects`, `publish_remote_artifacts`), authenticates researchers via RFC 8252 system-browser OAuth backed by a one-shot Rust `127.0.0.1:<port>/auth/callback` listener (`start_oauth_loopback_cmd`, `open_external_url_cmd`), surfaces inline license/language selection for unlocked drafts, displays recent revisions without exposing raw Git hashes, and links directly to the web porch (`PUBLIC_PORCH_URL`).

### S3-Compatible Object Publishing Pipeline (Cloudflare R2 First, Backblaze B2 Ready)
- **Provider-Agnostic SigV4 Adapter (`stoa-supabase/supabase/functions/_shared/s3.ts`):** Pure Web Crypto AWS Signature Version 4 signing with path-style addressing (`STOA_OBJECT_STORE_FORCE_PATH_STYLE=true` by default) and zero AWS SDK bundle weight. Deployments start on **Cloudflare R2** (`region=auto`, zero egress) while staying config-portable to **Backblaze B2 + Cloudflare Bandwidth Alliance** (using `storage_profile` on `public.object_blobs` and a future HMAC-checking Worker proxy for downloads without moving keys).
- **Content-Addressed Keys:** Objects are stored strictly at `blobs/sha256/<oid[0..2]>/<oid[2..4]>/<oid>`. Original paths and filenames live only in Postgres (`public.published_artifacts.path`) and are delivered solely through RFC 5987 `response-content-disposition=attachment` overrides.
- **Direct Upload & Verification (`publishing-status`, `upload-intent`, `upload-finalize`, `artifact-url`):**
  - `publishing-status` is a public quiet-when-unset capability probe returning upload limits and staging switches (`enabled`, `moderation_enabled`) with zero bucket names, endpoints, or credentials.
  - `upload-intent` enforces project ownership, per-file size bounds (100 MiB web default, 5 GiB desktop default), per-project quota (1 GiB staging default), and global `object_blobs` deduplication before issuing a presigned PUT URL binding `content-type: application/octet-stream`, `content-disposition: attachment`, `content-length`, and `x-amz-checksum-sha256`.
  - `upload-finalize` verifies the object in storage via signed `HEAD` (`x-amz-checksum-mode: ENABLED`, falling back to bounded streaming SHA-256 when a checksum header is absent), marks `object_blobs` and `lfs_objects` verified using `service_role`, optionally records a lightweight web revision in `public.commits`, and publishes `published_artifacts` (refusing to overwrite taken-down or already-published paths).
  - `artifact-url` accepts `POST` with optional `Authorization: Bearer` headers (never JWTs in query strings), enforces RLS, halted-project status, and `takedown_state in ('live', 'restored')`, and returns a short-lived presigned GET URL (`STOA_PRESIGN_TTL_SECONDS`, default 120s) forcing `application/octet-stream` and `attachment`.
- **Staging-Switched Moderation (`content-report`, `moderate-content`):** Stay disabled unless `STOA_MODERATION_ENABLED=true`. Both run through caller-scoped Supabase clients so Postgres triggers, rate limits, RLS, and `apply_moderation_action(...)` remain the single source of truth.

## 3. Cloudflare Workers static assets
- `apps/web` compiles via `@sveltejs/adapter-static` with `fallback: 'index.html'`.
- `apps/web/wrangler.jsonc` publishes that `build/` directory as Workers static assets for the Stoa web Worker. `assets.not_found_handling` is `single-page-application`, so a deep link serves `index.html`. There is no Worker script.
- Client-side routes (`/`, `/explore`, `/p/[id]`, `/p/[id]/review`, `/workspace/[id]`, `/dashboard`) fetch metadata from Supabase and stream repository trees and LFS objects from the Stoa Git/LFS HTTP server.
- Deployment setup notes are kept privately by the maintainers.

## 4. SPA guardrail
- Do **not** leave a `404.html` file in the static build output (`build/`). `apps/web/scripts/remove-spa-404.mjs` deletes it after `vite build`. With Workers `not_found_handling` set to `single-page-application`, unknown paths (`/p/[id]`, `/p/[id]/review`, `/workspace/[id]`, `/dashboard`) serve `index.html`.

## 5. Caching, Installable PWA & Edge Performance Strategy
- **Installable PWA (`apps/web`):**
  - `apps/web/static/manifest.webmanifest` and Porch-themed PNG/SVG icons in `apps/web/static/icons/` (`192x192`, `512x512`, maskable variants, `180x180` Apple touch icon, and `icon.svg`) configure standalone installability across desktop and mobile browsers.
  - `apps/web/src/service-worker/index.ts` (compiled by SvelteKit 3 via `$app/manifest`, `$app/env`, and `$app/service-worker`) precaches the root SPA shell (`/`), immutable Vite bundles, and static assets (excluding platform files like `_headers` and `/service-worker.js`).
  - Fetch policy (`apps/web/src/lib/pwa-cache.ts`): cache-first for precached immutable/static assets, network-first with cached `/` SPA shell fallback for regular page navigations, and strict bypass (`ignore` / `network-only`) for all cross-origin requests (Supabase, escrow RPCs, OAuth providers), non-`GET` requests, `/service-worker.js`, and `/auth/` or `/osf/` callback routes.
  - `apps/web/src/lib/pwa.svelte.ts` surfaces an offline indicator, a reload prompt when a new service worker is waiting, and an unobtrusive footer install control when `beforeinstallprompt` fires.
- **Phase 1 (Zero-Cost Client + CDN):**
  - Use **TanStack Query (Svelte Query)** and IndexedDB in `apps/web` and `apps/desktop` to cache feeds (including offline fallback on `/explore`) and parsed manuscripts across SPA route transitions.
  - Key immutable rendered artifacts and Git LFS pointers by `(project_id, commit_hash)` with `Cache-Control: public, max-age=31536000, immutable`.
- **Phase 2/3 (Edge Rate Limiting & Render Cache):**
  - Introduce **Upstash Redis** (`@upstash/redis/cloudflare`) behind Cloudflare Workers, never exposed directly to the browser, for rate limiting Git LFS batch endpoints/webhooks and caching expensive parsed `.Rmd`/JATS XML renders (`render:{commit_hash}`).
  - **Strict Exclusion:** Never cache `escrow_balance_usdc` or donation checkout states; always read live from Supabase/Base L2.