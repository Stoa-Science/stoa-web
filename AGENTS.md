# STOA: Agentic Development & Architecture Guide

## Project Identity
Stoa (`stoa.science`) is an open-access scientific publishing, open peer-review, and programmable micro-grant platform ("The Open Porch for Public Science"). Target release license: **GNU AGPLv3 or any later version** (`AGPL-3.0-or-later`).

This repository holds the Stoa web app (`apps/web`) and the public product and architecture specifications in `docs/`.

## Locked Tech Stack
- **Workspace:** pnpm workspace + Turborepo (`apps/web`). Shared packages come from Stoa-Science/stoa-shared as git dependencies pinned to a tag.
- **Web SPA (`apps/web`):** SvelteKit (`@sveltejs/adapter-static` with `fallback: index.html`, served as Cloudflare Workers static assets), TypeScript, TailwindCSS, **DaisyUI**, and **Iconify** (`@iconify/svelte`).

## Mandatory Context Routing
Read the relevant specification in `docs/` BEFORE designing or modifying code in that domain:
1. UI copy, researcher workflows, Open Foundations, or OSF imports -> `docs/01-product-and-lifecycle.md`
2. Workspace structure, Rust `gix` VCS, Git LFS server/client, or Tauri editor -> `docs/02-architecture-and-vcs.md`
3. SQL migrations, RLS policies, Edge Functions, or ORCID OAuth -> `docs/03-database-and-auth.md`
4. Donations, Base USDC escrow, milestone drips, or Stripe/ACH payouts -> `docs/04-financial-escrow.md`
5. Build order, testing standards, CI/CD, or AGPLv3 open-source prep -> `docs/05-sdlc-and-roadmap.md`

## Non-Negotiable Engineering Invariants
1. **No Raw Git or Crypto Exposed to Users:** Researchers click "Save Draft" or "Publish Revision" in the Tauri/Web editor; donors pay with fiat cards. Never surface raw Git/Git LFS CLI prompts, seed phrases, or gas fee prompts in UI flows.
2. **No Server-Side Arbitrary Code Execution:** Stoa renders R (`.Rmd`), Python, and Jupyter outputs statically via the Smart Parser. Never build remote code execution sandboxes.
3. **Zero Hardcoded Secrets:** All API keys, RPC endpoints, and Supabase credentials must load via environment variables with `.env.example` templates.
4. **Inclusive Scientific Framing:** Use broad terminology (*researchers, field studies, computational models, clinical trials, grassroots discovery*) rather than limiting copy to wet labs.

## Private working notes
Private working notes for agents live in the sibling checkout of the private Stoa-Science/stoa-ops repository, expected at `../stoa-ops`. They are not part of this repository. Do not copy them into this repository.
