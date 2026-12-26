# Security

Report a vulnerability in private. Do not open a public GitHub issue for a security report, and do not include live keys or data from a real study.

## How to report

1. Open a draft advisory: <https://github.com/Stoa-Science/stoa-web/security/advisories/new>
2. Describe the affected area, who can reach it, and a way to reproduce it.
3. If the page is unavailable, the repository owner still needs to turn on private vulnerability reporting under Settings, then Code security. Until that switch is on, contact a maintainer of the Stoa-Science organization directly. Do not send the report to a public channel.

We will acknowledge the report and work on a fix before any public disclosure.

## What to include

- The version or commit you tested.
- Whether the issue is in the web SPA, PWA service worker, client-side auth or publishing flows, or static deployment headers.
- The impact: data exposure, a broken access check, or a fund movement on a test network.

## Out of scope

- Mainnet deployment. Stoa refuses mainnet chain ids and live Stripe keys. Do not send a mainnet key.
- Missing rate limits or scanners against a local Supabase stack you started yourself.
- Findings that require a stolen service role key. Treat that key as compromised and rotate it.
- Issues solely in the desktop app, shared packages, database policies or Edge Functions, or smart contracts. Report those on their respective repositories.

## Dependency exceptions

`pnpm audit` ignores one advisory, `GHSA-fc5q-39xc-vjpf` (`picomatch` 4.0.7), through 2027-01-24. It is a dev and build-time package only. The reason, the review date, and how to remove the ignore are in `docs/audit-exceptions.md`. The CI audit job fails after that date if the ignore is still present.

## Supported versions

Security fixes target the default branch. Release tags, once they exist, will be listed here.
