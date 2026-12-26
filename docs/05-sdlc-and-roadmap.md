# Full Software Development Lifecycle (SDLC) & Execution Roadmap

## Phase 1: Workspace Foundation & Auth (Weeks 1-2)
- Initialize Turborepo (`apps/web`, `packages/ui`, `packages/types`) and Cargo workspace (`crates/stoa-vcs-engine`, `crates/stoa-parser`).
- Configure local Supabase Docker stack (`supabase init`), apply initial SQL migrations + RLS policies, and wire ORCID OIDC (`custom:orcid`) + GitHub/Google login.
- **Exit Gate:** Researcher signs in via ORCID, creates a draft project record in Postgres, and views it on a Cloudflare Workers-compatible SvelteKit SPA route.

## Phase 2: Rust Git/LFS Engine & Split-Screen Editor (Weeks 3-5)
- Implement `stoa-vcs-engine` using `gix` to create bare/working repositories, manage `.gitattributes` rules, and run a native Rust Git Smart HTTP + Git LFS Batch API server.
- Build shared split-screen manuscript editor in `packages/ui` and wrap it in `apps/desktop` (Tauri v2) with native folder watching and background Git LFS sync.
- **Exit Gate:** Researcher edits a manuscript and attaches a 50MB dataset in Tauri; app silently commits via `gix`, tracks the binary via Git LFS, and renders the revision timeline in `apps/web`.

## Phase 3: Open Porch Review & OSF Bridge (Weeks 6-7)
- Build commit-anchored `review_threads` UI and automated cryptographic Heartbeat email pings.
- Implement OSF OAuth import and webhook listener for passive activity updates.
- **Exit Gate:** External user posts a reproducibility check on a specific commit hash; OSF file updates automatically post activity heartbeats.

## Phase 4: Base L2 USDC Escrow & Fiat Facade (Weeks 8-10)
- Write, fuzz-test (Foundry), and audit `StoaProjectEscrow.sol` on Base Sepolia testnet.
- Integrate fiat-to-USDC onramp, ERC-4337 Paymaster sponsorship, and Stripe Connect ACH payout webhooks.
- **Exit Gate:** End-to-end testnet donation splits 90/5/5 in USDC, unlocks a tranche on milestone commit, and triggers a simulated fiat payout.

## Phase 5: Security Hardening and AGPLv3 Open-Source Release
- `cargo clippy --workspace --all-targets -- -D warnings`, TypeScript strict checks, RLS penetration tests, and git history secret scans (`gitleaks`) run in CI.
- `LICENSE` is the GNU AGPLv3 text. `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and `SECURITY.md` describe how to participate and how to report a vulnerability in private.
- Publishing or mirroring a public repository waits for an explicit decision by the project owner.