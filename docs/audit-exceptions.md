# Audit exceptions

## GHSA-fc5q-39xc-vjpf

| | |
| --- | --- |
| Package | `picomatch` 4.0.7 |
| Recorded | 2026-11-17 |
| Last reviewed | 2026-12-24 |
| Review by | 2027-01-24 |

`picomatch` 4.0.7 matches [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf), a regular-expression denial of service in single-branch repeated extglobs. The advisory covers every release through 4.0.7. Re-checked on 2026-12-24: 4.0.7 is still the newest published release on npm, so there is no patched version to install.

The package is only a dev and build-time dependency, reached through Vite, `svelte-check`, and typescript-eslint. It is not shipped in the static web bundle.

`pnpm-workspace.yaml` lists this GHSA and no other under `audit.ignore`. That is the pnpm 12.4 name for the older `auditConfig.ignoreGhsas` list. pnpm still reads the old name, and the `audit` section wins if both are set. Do not add a second ignore entry.

The audit job in `.github/workflows/ci.yml` compares the UTC date with 2027-01-24. On 2027-01-25 or later the job fails even while the ignore is still present, so the exception cannot stay silent. `cargo audit` is unchanged and still runs when the date check and `pnpm audit` pass.

### Removal

When a patched `picomatch` exists:

1. Upgrade it, with an override if the direct packages have not moved yet.
2. Delete `GHSA-fc5q-39xc-vjpf` from `audit.ignore` in `pnpm-workspace.yaml`. Remove the `audit` block if the list is empty.
3. Delete the date check step in `.github/workflows/ci.yml`.
4. Delete this section.
5. Confirm `pnpm audit --audit-level moderate` exits 0 with no ignore.

Renew the date only after a new review, and change it in this file and in the workflow together.
