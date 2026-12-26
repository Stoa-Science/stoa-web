# Supabase Database Schema & ORCID Authentication

SQL migrations, local Supabase config (`supabase/config.toml`), pgTAP RLS suites, and Deno Edge Functions live in `Stoa-Science/stoa-supabase`.

## 1. Authentication Strategy (Supabase Auth)
- **Primary Researcher Provider:** Configure **ORCID** using Supabase **Custom OAuth/OIDC Providers** (`provider: 'custom:orcid'`, issuer `https://orcid.org`, PKCE enabled, `email_optional: true` so researchers without a public ORCID email can sign in). Do **not** use Supabase Third-Party Auth, so that `auth.users` generates standard UUIDs compatible with `auth.uid()` foreign keys. Linking ORCID is the only path that promotes a donor to researcher. `sync_my_orcid` and the identity trigger both require `provider = 'custom:orcid'`.
- **Secondary / Donor Providers:** Enable GitHub, Google, Microsoft, and Magic Link Email via standard Supabase Auth for donors and community reviewers. Microsoft uses the built-in provider `azure`. It is a convenience login, the same as GitHub and Google, and it does not promote a researcher.
- **Identity Linking & Account Email:** Allow users who sign up via Email, GitHub, Google, or Microsoft to link their ORCID iD later via `supabase.auth.linkIdentity({ provider: 'custom:orcid' })` to upgrade to a verified researcher account. The dashboard offers that ORCID link. It does not offer a separate link button for GitHub, Google, or Microsoft. Researchers who sign in via ORCID without a public ORCID email can attach and verify an account email on `/dashboard` (`supabase.auth.updateUser({ email }, { emailRedirectTo })`) so Stoa can send activity check links.

### Microsoft Entra app registration

Register the app in Microsoft Entra ID before enabling `[auth.external.azure]`. Leave that block `enabled = false` until the client id and secret exist. Do not commit those values.

- Supported account types: "Accounts in any organizational directory and personal Microsoft accounts" (the common tenant).
- Platform: Web.
- Redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
- Create a client secret. Put the application (client) ID in `SUPABASE_AUTH_EXTERNAL_AZURE_CLIENT_ID` and the secret value in `SUPABASE_AUTH_EXTERNAL_AZURE_SECRET`.
- Delegated Microsoft Graph API permissions: `openid`, `email`, `profile`, and `User.Read`.
- Tenant URL in `stoa-supabase/supabase/config.toml` and hosted Auth settings: `https://login.microsoftonline.com/common` (without `/v2.0`, because Supabase Auth appends `/oauth2/v2.0/authorize` and `/oauth2/v2.0/token`). Keep `skip_nonce_check` false.
- The sign-in call uses `signInWithOAuth({ provider: 'azure', options: { scopes: 'openid email profile', redirectTo } })`. `redirectTo` is the same `/auth/callback` URL the other providers use. PKCE stays on.

Microsoft emails are not always verified. If Auth links two accounts because the email matches, an unverified Microsoft address can take over an existing account. On the Entra app, add the optional ID token claims `email` and `xms_edov` (email domain owner verified), as described in the [Supabase Azure guide](https://supabase.com/docs/guides/auth/social-login/auth-azure). In the app manifest, set `optionalClaims.idToken` to include both claims (`essential` false) and `optionalClaims.accessToken` to include `xms_edov`. Supabase Auth reads `xms_edov` to decide whether that email is safe to use for identity linking. The ID token claims are the ones that stop the takeover. Note that Entra ID accounts whose directory `mail` attribute is empty (such as mailbox-less tenant admin accounts) omit the `email` claim from the ID token and are rejected unless `email_optional` is enabled.

### Google OAuth app registration

Register a Google OAuth 2.0 Web application client in Google Cloud Console (Google Auth Platform) before enabling `[auth.external.google]`. Leave that block `enabled = false` in `stoa-supabase/supabase/config.toml` for local dev and do not commit credentials.

- Audience: **External**, published to **Production** with only non-sensitive scopes (`openid`, `email`, `profile`). Skip uploading an app logo until brand verification is desired so personal and institutional Google accounts can sign in immediately without review.
- Authorized domains: Google requires top private domains (eTLD+1), so list `<project-ref>.supabase.co` and the app host's private domain (for example `<subdomain>.workers.dev` or `stoa.science`), not bare public suffixes (`supabase.co` or `workers.dev`).
- Client type: Web application.
- Authorized JavaScript origins: the web app origin (for example `https://stoa-web.<subdomain>.workers.dev`).
- Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
- In hosted Supabase Auth settings, paste the Client ID and Client Secret and keep **Skip nonce checks** off for the web PKCE flow. Google sign-in creates a donor account and never promotes a user to researcher.

## 2. Core PostgreSQL Tables (Row Level Security Mandatory)
- `users`:
  - `id` (uuid, PK, references `auth.users`)
  - `orcid_id` (text, unique, nullable)
  - `full_name` (text)
  - `affiliation` (text, nullable)
  - `bio` (text)
  - `role` (enum: `'donor'`, `'researcher'`, `'moderator'`, `'admin'`)
  - `stripe_connect_account_id` (text, nullable)
- `projects`:
  - `id` (uuid, PK)
  - `owner_id` (uuid, FK -> `users.id`)
  - `title` (text)
  - `plain_english_summary` (text)
  - `technical_abstract` (text)
  - `field_id` (uuid, FK -> `taxonomy_nodes.id`, required, level `field`)
  - `subfield_id` (uuid, FK -> `taxonomy_nodes.id`, nullable, level `subfield` and a child of `field_id`)
  - `status` (enum: `'draft'`, `'active'`, `'paused'`, `'open_foundation'`, `'halted'`, `'completed'`)
  - `license` (enum: `'cc-by-4.0'`, `'cc0-1.0'`; nullable on drafts, required when publishing, immutable after `published_at` is set)
  - `language_code` (text, ISO 639-1 two-letter lowercase code, default `'en'`, immutable after `published_at` is set)
  - `published_at` (timestamptz, nullable, server-stamped on first publish)
  - `all_artifacts_taken_down` (boolean, default false, trigger-maintained rollup hiding a project from search only when it has published artifacts and none remain live or restored)
  - `repo_slug` (text, unique, maps to bare Git + Git LFS storage path)
  - `escrow_contract_address` (text, unique, nullable)
  - `escrow_balance_usdc` (numeric, default 0)
  - `successor_project_id` (uuid, FK -> `projects.id`, nullable)
  - `forked_from_project_id` (uuid, FK -> `projects.id`, nullable, immutable once set by `fork_project`)
  - `forked_from_commit_hash` (text, nullable, immutable once set by `fork_project`)
  - `osf_node_id` (text, unique, nullable)
  - `last_verified_at` (timestamptz)
  - `created_at` (timestamptz)
- `taxonomy_nodes`:
  - `id` (uuid, PK)
  - `slug` (text, unique, stable, lowercase)
  - `parent_id` (uuid, FK -> `taxonomy_nodes.id`, null for a field)
  - `level` (enum: `'field'`, `'subfield'`, `'topic'`)
  - `scheme` (text, `openalex` or `stoa`)
  - `external_id` (text, OpenAlex id such as `fields/17`, or a Stoa id)
  - `sort_order` (integer)
  - Public read. Insert, update, and delete require `users.role = 'admin'`.
  - Display labels are not columns. The web app translates `slug`.
  - Seeded from the OpenAlex field and subfield list (CC0), plus Stoa fields `grassroots-discovery` and `other`. Topics are allowed and not seeded yet.
- `commits`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`)
  - `commit_hash` (text; unique per `(project_id, commit_hash)` so forked derivative studies can inherit commit history without collisions)
  - `parent_hash` (text, nullable)
  - `summary` (text)
  - `author_id` (uuid, FK -> `users.id`)
  - `is_milestone` (boolean, default false)
  - `created_at` (timestamptz)
- `object_blobs` (`service_role` only; no client grants or policies):
  - `oid` (text, PK, 64-character lowercase SHA-256 hex)
  - `size_bytes` (bigint)
  - `storage_profile` (text, default `'default'`, supporting future Backblaze B2 migration or multi-tier storage)
  - `storage_key` (text, unique, content-addressed `blobs/sha256/aa/bb/<oid>`)
  - `verified` (boolean, default false)
  - `verified_at`, `created_at` (timestamptz)
- `lfs_objects`:
  - `project_id` (uuid, FK -> `projects.id`), `oid` (text, SHA-256 hash) with composite PK `(project_id, oid)` so Open Foundations derivative studies can share content-addressed blobs
  - `size_bytes` (bigint)
  - `verified` (boolean, default false; client inserts cannot set `verified = true`, only `service_role` marks verified)
  - `created_at` (timestamptz)
- `uploads`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`)
  - `declared_by` (uuid, FK -> `users.id`)
  - `sha256` (text, 64-character lowercase SHA-256 hex)
  - `declared_size`, `observed_size` (bigint)
  - `path` (text), `kind` (enum: `'manuscript'`, `'dataset'`, `'supplement'`), `declared_mime` (text, nullable)
  - `status` (text: `'uploading'`, `'verifying'`, `'verified'`, `'rejected'`, `'expired'`)
  - `expires_at`, `created_at` (timestamptz)
  - Owner and uploader read only; all writes go through `service_role` Edge Functions.
- `published_artifacts`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`)
  - `commit_hash` (text, validated against `commits` for the same project)
  - `path` (text, safe relative path; unique per `(project_id, commit_hash, path)`)
  - `oid` (text, FK -> `object_blobs.oid`)
  - `size_bytes` (bigint), `declared_mime` (text, nullable)
  - `kind` (enum: `'manuscript'`, `'dataset'`, `'supplement'`)
  - `license` (enum: `'cc-by-4.0'`, `'cc0-1.0'`)
  - `language_code` (text, ISO 639-1 two-letter lowercase code)
  - `takedown_state` (enum: `'live'`, `'under_review'`, `'taken_down'`, `'restored'`)
  - `takedown_notice` (text, nullable public tombstone message)
  - `created_at` (timestamptz)
  - Public read on listed projects (including taken-down tombstones; download signing refuses anything outside `'live'` and `'restored'`). Writes are `service_role` or via `apply_moderation_action`.
- `content_reports`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`), `artifact_id` (uuid, FK -> `published_artifacts.id`, nullable)
  - `reporter_id` (uuid, FK -> `users.id`, forced from `auth.uid()`)
  - `category` (text: `'copyright'`, `'privacy'`, `'safety'`, `'spam'`, `'misconduct'`, `'other'`)
  - `body` (text, 20 to 4000 characters), `report_hash` (text, server-only dedup hash)
  - `status` (text: `'open'`, `'reviewing'`, `'resolved'`, `'dismissed'`)
  - `created_at` (timestamptz)
  - Any signed-in user may report a listed project or artifact (rate-limited in Postgres to 10 reports per 10 minutes per user). Reporters can read their own submissions; moderators and admins can read all reports.
- `moderation_actions` (append-only audit log):
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`), `artifact_id` (uuid, nullable), `report_id` (uuid, nullable), `actor_id` (uuid, FK -> `users.id`)
  - `kind` (enum: `'takedown'`, `'restore'`, `'halt_project'`, `'unhalt_project'`, `'dismiss_report'`)
  - `reason` (text, 10 to 4000 characters), `public_notice` (text, nullable), `created_at` (timestamptz)
  - Updates and deletes are blocked by trigger. Moderators and admins read the log and perform atomic transitions through `public.apply_moderation_action(...)`.
- `review_threads`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`)
  - `parent_id` (uuid, FK -> `review_threads.id`, nullable; replies only)
  - `commit_hash` (text, required on the root note, null on a reply, must belong to the same project)
  - `author_id` (uuid, FK -> `users.id`)
  - `category` (enum: `'peer_review'`, `'reproducibility_check'`, `'fraud_flag'`, `'question'`)
  - `body` (text)
  - `status` (enum: `'open'`, `'resolved'`, `'escalated'`)
  - `created_at` (timestamptz)
- `activity_heartbeats`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`)
  - `source` (enum: `'email'`, `'osf'`)
  - `state` (enum: `'pending'`, `'confirmed_active'`, `'confirmed_paused'`, `'recorded'`, `'superseded'`)
  - `summary` (text, public)
  - `token_hash`, `signature`, `nonce` (server only; the raw email token is never stored)
  - `delivery_id` (text, nullable, idempotency key for OSF deliveries)
  - `expires_at`, `consumed_at`, `created_at` (timestamptz)
- `osf_files`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`)
  - `osf_file_id`, `name`, `path` (text)
  - `size_bytes` (bigint, nullable)
  - `modified_at`, `imported_at` (timestamptz)
- `donations`:
  - `id` (uuid, PK)
  - `project_id` (uuid, FK -> `projects.id`)
  - `donor_id` (uuid, FK -> `users.id`, nullable)
  - `amount_usd` (numeric)
  - `fee_covered_by_donor` (boolean)
  - `show_name` (boolean, default false; the donor may show their display name on the public supporter list, and only that donor can change the flag)
  - `tx_hash` (text, unique)
  - `status` (enum: `'pending'`, `'escrowed'`, `'cascaded'`, `'refunded'`)
- `project_contributors`:
  - `id` (uuid, PK), `project_id` (uuid, FK -> `projects.id`), `user_id` (uuid, FK -> `users.id`), `invited_by` (uuid, FK -> `users.id`)
  - `role` (enum: `'co_author'`, `'contributor'`), `status` (enum: `'invited'`, `'accepted'`, `'declined'`)
  - `credit_order` (integer, 1 to 500), `contribution_note` (text, up to 300 chars), `created_at`, `responded_at` (timestamptz)
  - Unique `(project_id, user_id)`. Consent trigger forces `status = 'invited'` on insert; only the invited user can accept/decline while only the lead edits credit metadata. Public reads return accepted contributors on listed projects only.
- `field_pool_gifts`:
  - `id` (uuid, PK), `field_id` (uuid, FK -> `taxonomy_nodes.id`, level `field`), `subfield_id` (uuid, nullable, subfield or topic under `field_id`), `donor_id` (uuid, nullable)
  - `amount_usd`, `charge_usd` (numeric), `amount_usdc_base`, `pool_share_base`, `treasury_share_base` (bigint; trigger enforces 95% field pool and 5% plus integer dust to operations)
  - `fee_covered_by_donor`, `show_name` (boolean, default false), `onramp_reference` (text, nullable), `tx_hash` (text, unique, nullable), `status` (enum: `'pending'`, `'escrowed'`, `'cascaded'`, `'refunded'`)
  - Donors read their own gifts and may toggle `show_name` (including NULL-safe trigger checks). Inserts and escrow settlement (`mark_field_pool_gift_escrowed`) are `service_role` only.
- `field_pool_cycles` & `field_pool_votes`:
  - `field_pool_cycles`: `id`, `slug` (unique), `title`, `status` (`'open'`, `'closed'`, `'distributed'`), `opens_at`, `closes_at`, `created_at`. Public read, `service_role` write.
  - `field_pool_votes`: `id`, `cycle_id`, `field_id`, `project_id`, `voter_id`, `rationale` (up to 500 chars), `created_at`, `updated_at`, unique `(cycle_id, field_id, voter_id)`. Private voter RLS (voters read/write/withdraw only their own row while the cycle is open). Trigger enforces open cycle window, eligible project in field, and blocks project leads and accepted co-authors from voting for their own study.

### Additional RPCs
- `fork_project(source_project_id, new_title, new_license, adopt_foundation)` (authenticated): atomically creates a draft derivative study, copies commits, LFS pointers, and `live`/`restored` artifacts, locks `CC BY 4.0` carry-over, and sets `successor_project_id` on `open_foundation` adoption for ORCID-verified researchers.
- `search_researchers(search_text, max_results)` (authenticated): searches public `users` profiles by name, affiliation, or ORCID iD without exposing emails or payout identifiers.
- `field_pool_summary(target_field_slug)`, `field_pool_public_donors(target_field_id, max_rows)`, and `field_pool_standings(target_cycle_id, target_field_id)` (anon + authenticated): live aggregate pool totals, opted-in public donor rows, and aggregate non-binding advisory standings without exposing voter identities or rationales.

`search_projects` is the public porch reader. It matches title (highest weight), plain-language summary, and technical abstract, then filters by field slug, subfield slug, status, and optional two-letter ISO 639-1 language code (language is a filter, never a gate). Results are keyset pages on rank, then `created_at`, then id, and include `license`, `language_code`, `published_at`, `forked_from_project_id`, and `forked_from_commit_hash`. Only published `active`, `paused`, `open_foundation`, and `completed` rows that are not halted and do not have `all_artifacts_taken_down = true` are searchable. Draft and halted text is not in the search index. The function runs as the caller, so row level security still applies.