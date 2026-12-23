# Private-first device journal migration — release status

**Status: implemented and verified in CI; release remains blocked by production safety gates.** GitHub PR [#263](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/263) is open as a draft. No production database, Storage object, account, configuration, or deployment was changed.

## Candidate

- Branch: `codex/private-first-journal-migration`
- Base: `85f71067add71133322d1919ad9f6506b791bfa3`
- Version and release tags: unchanged.
- Concurrent work: PR #262 is an open draft against the same base and adds MFA protections. This candidate detects and calls its `deardaily_mfa_gate_satisfied()` function when present, and has a verified-factor fallback. The feature still needs integration testing against the final main branch after PR #262 is independently reviewed and resolved.

## Implemented behavior

- Guest entries remain in the browser's local journal across registration, sign-out, cloud editing, cloud deletion, and account switching.
- Email signup with local entries offers an explicit one-time copy checkbox or keep-local choice. A signup-time intent is recorded privately by an Auth trigger; email verification and the original local signup receipt are required before copying.
- Existing-account sign-in, OAuth, recovery, session restoration, and token refresh do not start a copy. A different account cannot resume an account-bound partial copy.
- The migration reserves a fixed source-to-target manifest before entry upload. Retries reuse stable target IDs, reread and compare supported fields, verify pins, and finish only after the server confirms every item. Imported entries remain private.
- Signed-in dashboards no longer preview local drafts. The guest editor route and transfer actions preserve the guest/cloud boundary.
- Titles, body/rich document, date, mood (including unset), tags, category, music metadata, preset cover/icon, pins, and local ordering timestamps are carried over. Existing saved `Calm` values are retained; the default mood is no longer silently applied to new entries.
- Guest uploaded photo/voice references are deliberately rejected before upload because this implementation has no safe private-media copy contract. Local originals remain available and the UI/legal copy explains this limitation.

## Verification

| Check | Result |
| --- | --- |
| Local unit suite | **PASS** — 104 files, 516 tests |
| TypeScript, ESLint, production build | **PASS** |
| SEO, PWA, service worker, security headers, release-page checks | **PASS** |
| `npm audit --audit-level=high` and `npm audit --omit=dev` | **PASS** — 0 vulnerabilities each |
| Exact-head GitHub verify workflow #741 | **PASS** on implementation head `5a714d2`; route readiness, Chromium/Firefox/WebKit offline suites, isolated migration replay, comments/Auth integration, private-entry/voice and profile-image checks all passed |
| Isolated database suite | **PASS** — 26 SQL files, 750 pgTAP assertions; `device_journal_migration.test.sql` passed |
| CodeQL and dependency review | **PASS** on implementation head `5a714d2` |
| 37-entry migration lifecycle | Covered by synthetic unit/browser/database checks for content fidelity, pins, local/cloud independence, retry, cloud adds/deletes, local edits, and Account B isolation |
| Local browser/pgTAP execution | **BLOCKED locally** — browser download returned HTTP 403 and Docker/Postgres are unavailable. GitHub CI supplied passing isolated browser and database evidence. |
| Hosted migration list and dry run | **NOT VERIFIED** in this checkout; no hosted migration was attempted. |

A documentation-only release-status refresh follows workflow #741; its own exact-head checks must pass before merge. Unit fixtures and CI journeys use synthetic data only. No real journal rows or private user content were read, exported, or modified.

## Remaining release blockers and owner actions

1. Integrate and review concurrent PR #262 with this candidate, then rerun the complete current-head CI and migration tests. Keep MFA and RLS controls enabled.
2. From the trusted owner machine, verify the linked Supabase project reference and full hosted migration history. Existing release records warn that the hosted ledger has needed reconciliation; do not use a blanket `db push` or fabricate migration history. Apply only the reviewed migration after the history and exact dry run are proven safe.
3. Create a fresh coordinated encrypted database/Auth plus Storage recovery point. Preserve it off-device and complete an isolated restore, matching object hashes and references. The previously reported Dec 20 backup is not a current recovery point for later live writes.
4. Obtain required independent review and verify branch protection, production project association, rollback deployment, and production flags. Do not merge, apply the migration, enable rollout, or deploy before these gates pass.

The current environment has no authenticated Supabase CLI session or access to the owner's local backup directory. Those platform-enforced access gaps cannot be resolved by guessing credentials or by using the Dec 20 backup as a substitute.

## Rollback notes

The database change is additive for migration state and private entry ordering, but also changes the `mood` column to allow an unset value and replaces private page/pin routines. Do not manually reverse or drop the schema after copies exist: that can discard durable migration receipts or ordering metadata. If the frontend must be reverted, retain the additive tables/receipts and use a reviewed forward migration for any schema adjustment. Recover production only from a verified coordinated database/Auth and Storage restore point; do not restore an older archive over newer live writes.

## Research and implementation references

- `docs/DEVICE_JOURNAL_MIGRATION.md` — lifecycle, RPC contract, privacy and recovery limitations.
- `supabase/migrations/20261222000200_private_first_device_journal_copy.sql` — server-side signup intent, claim, manifest, verification, pins, ordering, and access controls.
- `supabase/tests/database/device_journal_migration.test.sql` — synthetic database permission and lifecycle checks.
- Official Supabase guidance: [user metadata can be changed by signed-in users](https://supabase.com/docs/guides/auth/managing-user-data), so it is used only to capture explicit signup intent and never as ongoing authorization; [database migration workflow](https://supabase.com/docs/guides/deployment/database-migrations) calls for checking local/remote migration history before deployment; [database backups exclude Storage file bytes](https://supabase.com/docs/guides/platform/backups), so both database and media must be recovered and verified.
