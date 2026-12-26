# Full Software Development Lifecycle (SDLC) & Execution Roadmap

## Phase 1: Repository Foundations & Auth (Weeks 1-2)
- Set up the split pnpm/Turborepo workspaces (`stoa-web`, `stoa-shared`, `stoa-desktop`), the Cargo workspace in `stoa-desktop` (`crates/stoa-vcs-engine`, `crates/stoa-parser`), and the database and contract repos (`stoa-supabase`, `stoa-contracts`).
- Configure the local Supabase Docker stack in `stoa-supabase` (`pnpm db:start`, `pnpm db:reset`), apply initial SQL migrations + RLS policies, and wire ORCID OIDC (`custom:orcid`) + GitHub, Google, Microsoft, and Email login.
- **Exit Gate:** Researcher signs in via ORCID, creates a draft project record in Postgres, and views it on a Cloudflare Workers-compatible SvelteKit SPA route.

## Phase 2: Rust Git/LFS Engine & Split-Screen Editor (Weeks 3-5)
- Implement `stoa-vcs-engine` in `stoa-desktop` using `gix` to create bare/working repositories, manage `.gitattributes` rules, and run a native Rust Git Smart HTTP + Git LFS Batch API server.
- Build the shared split-screen manuscript editor in `@stoa/ui` (`stoa-shared/packages/ui`) and wrap it in `stoa-desktop/apps/desktop` (Tauri v2) with native folder watching and background Git LFS sync.
- **Exit Gate:** Researcher edits a manuscript and attaches a 50MB dataset in Tauri; app silently commits via `gix`, tracks the binary via Git LFS, and renders the revision timeline in `stoa-web`.

## Phase 3: Open Porch Review & OSF Bridge (Weeks 6-7)
- Build commit-anchored `review_threads` UI in `stoa-web` and automated cryptographic Heartbeat email pings in `stoa-supabase`.
- Implement OSF OAuth import and webhook listener in `stoa-supabase` and `stoa-web` for passive activity updates.
- **Exit Gate:** External user posts a reproducibility check on a specific commit hash; OSF file updates automatically post activity heartbeats.

## Phase 4: Base L2 USDC Escrow & Fiat Facade (Weeks 8-10)
- Write, fuzz-test (Foundry), and audit `StoaProjectEscrow.sol` in `stoa-contracts` on Base Sepolia testnet.
- Integrate fiat-to-USDC onramp, ERC-4337 Paymaster sponsorship, and Stripe Connect ACH payout webhooks across `stoa-shared/packages/fiat`, `stoa-supabase`, and `stoa-web`.
- **Exit Gate:** End-to-end testnet donation splits 90/5/5 in USDC, unlocks a tranche on milestone commit, and triggers a simulated fiat payout.

## Phase 5: Security Hardening and AGPLv3 Open-Source Release
- Each repository runs its own CI checks: `cargo clippy --workspace --all-targets -- -D warnings` (`stoa-desktop`), TypeScript strict checks and `pnpm audit` (`stoa-shared`, `stoa-web`, `stoa-desktop`), RLS penetration tests and Deno checks (`stoa-supabase`), Foundry tests (`stoa-contracts`), and git history secret scans (`gitleaks`) across all repositories.
- Every repository ships `LICENSE` (GNU AGPLv3 text), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and `SECURITY.md` describing how to participate and how to report a vulnerability in private.
- Publishing or mirroring any repository waits for an explicit decision by the project owner.