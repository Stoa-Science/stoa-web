# Contributing to Stoa

Stoa is the open porch for public science. The code is licensed under the GNU Affero General Public License, version 3 or any later version (`AGPL-3.0-or-later`). The full text is `LICENSE`.

## What we welcome

Fixes, tests, documentation, and features that help researchers publish, review, and fund work in public. Use broad language: researchers, field studies, computational models, clinical trials, and grassroots discovery.

## Setup

- Node.js 22 or newer, and pnpm (the version in `package.json`). Do not use npm or yarn to install dependencies.

```sh
pnpm install
cp apps/web/.env.example apps/web/.env
```

Leave secrets empty in git. Copy real values into untracked env files only.

## Checks

```sh
pnpm check
pnpm lint
pnpm test:unit
pnpm audit --audit-level moderate
```

Fiat and escrow UI tests stay in test mode and on Base Sepolia. Do not point the app at mainnet or live Stripe keys, and do not put secrets in the repo.

## Commits

Use a conventional commit subject: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, or `chore:`.

Keep pull requests focused. Do not commit `.env` files, service role keys, ORCID or OSF client secrets, Stripe keys, or access tokens.

## Security

Report vulnerabilities in private. See `SECURITY.md`. Do not open a public issue for a security bug.
