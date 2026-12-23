# Private-first device journal migration — release status

**Status: implemented in a draft candidate; not yet release-ready.** GitHub PR [#263](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/263) is open at `c7d5941735ce5a88ff34c7c41ac09ecce0c787ea`. No production database, Storage object, account, configuration, or deployment was changed.

## Candidate

- Branch: `codex/private-first-journal-migration`
- Base: `85f71067add71133322d1919ad9f6506b791bfa3`
- Version and release tags: unchanged.
- Concurrent work: PR #262 is an open draft against the same base and adds MFA protections. This candidate's migration detects and uses its MFA gate if present. It must be integration-tested against the final main branch before migration or release.

## Implemented behavior

- Guest entries remain in the browser's local journal across registration, sign-out, cloud editing, cloud deletion, and account switching.
- Email signup with local entries offers an explicit one-time copy checkbox or keep-local choice. A signup-time intent is recorded privately by an Auth trigger; email verification and the original local signup receipt are required before copying.
- Existing-account sign-in, OAuth, recovery, session restoration, and token refresh do not start a copy. A different account cannot resume an account-bound partial copy.
- The migration reserves a fixed source-to-target manifest before entry upload. Retries reuse stable target IDs, reread and compare supported fields, verify pins, and finish only after the server confirms every item. Imported entries remain private.
- Signed-in dashboards no longer preview local drafts. The guest editor route and transfer actions preserve the guest/cloud boundary.
- Titles, body/rich document, date, mood (including unset), tags, category, music metadata, preset cover/icon, pins, and local ordering timestamps are carried over. Existing saved `Calm` values are retained; the default mood is no longer silently applied to new entries.
- Guest uploaded photo/voice references are deliberately rejected before upload because this implementation has no safe private-media copy contract. Local originals remain available and the UI/legal copy explains this limitation.

## Local verification

| Check | Result |
| --- | --- |
| Unit suite | **PASS** — 104 files, 516 tests |
| TypeScript | **PASS** |
| ESLint | **PASS** |
| Production build | **PASS** — 2,290 modules transformed |
| SEO static checks | **PASS** — 7 pages, 12 sitemap URLs, icons/schema/crawler/privacy controls |
| `npm audit --audit-level=high` | **PASS** — 0 vulnerabilities |
| `npm audit --omit=dev` | **PASS** — 0 vulnerabilities |
| `git diff --check` | **PASS** |
| 37-entry migration lifecycle | Covered by synthetic unit tests, including metadata/content fidelity, pins, cloud adds/deletes, local edits, retries, and Account B isolation |
| Playwright offline browser suite | **BLOCKED locally** — pinned browser download returned HTTP 403; the host's `/usr/bin/chromium` wrapper points to a missing `/usr/lib/chromium/chromium` executable. The test harness supports an explicit browser executable path, but this host has no runnable Chromium binary. CI must supply browser evidence. |
| Supabase pgTAP / migration replay | **BLOCKED locally** — local Postgres on `127.0.0.1:54322` is unavailable; Docker and `psql` are absent. |
| Hosted migration list and dry run | **BLOCKED in this checkout** — `npx supabase migration list --linked` and `npx supabase db push --dry-run --linked` both fail with `ProjectRefNotLinkedError`. No remote migration was attempted. |

Unit fixtures use synthetic records only. No real journal rows or private user content were read, exported, or modified.

## Release blockers and owner actions

1. Run exact-head GitHub CI for this candidate, including isolated Supabase migration replay, pgTAP, browser journeys, and integration with concurrent PR #262. Fix any failures and repeat checks.
2. From the trusted owner machine, verify the linked project reference and full hosted migration history. Existing release records warn that the hosted ledger has needed reconciliation; do not use a blanket `db push` or fabricate migration history. Apply only the reviewed migration after the history and exact dry run are proven safe.
3. Create a current coordinated encrypted database/Auth plus Storage recovery point. Preserve it off-device and complete a fresh isolated restore, matching object hashes and references. The previously reported Dec 20 recovery is useful evidence, but is not a new Dec 23 recovery point.
4. Keep the PR unmerged and production unchanged until recovery, migration compatibility, exact-head CI, branch protections, and deployment rollback target are verified. Any required independent review remains required.

## Rollback notes

The database change is additive for migration state and private entry ordering, but also changes the `mood` column to allow an unset value and replaces private page/pin routines. Do not manually reverse or drop the schema after copies exist: that can discard durable migration receipts or ordering metadata. If the frontend must be reverted, retain the additive tables/receipts and use a reviewed forward migration for any schema adjustment. Recover production only from a verified coordinated database/Auth and Storage restore point; do not restore the older Dec 20 archive over newer live writes.

## Research and implementation references

- `docs/DEVICE_JOURNAL_MIGRATION.md` — lifecycle, RPC contract, privacy and recovery limitations.
- `supabase/migrations/20261222000200_private_first_device_journal_copy.sql` — server-side signup intent, claim, manifest, verification, pins, ordering, and access controls.
- `supabase/tests/database/device_journal_migration.test.sql` — synthetic database permission and lifecycle checks.
- Official Supabase guidance: [user metadata can be changed by signed-in users](https://supabase.com/docs/guides/auth/managing-user-data), so it is used only to capture explicit signup intent and never as ongoing authorization; [database migration workflow](https://supabase.com/docs/guides/deployment/database-migrations) calls for checking local/remote migration history before deployment; [database backups exclude Storage file bytes](https://supabase.com/docs/guides/platform/backups), so both database and media must be recovered and verified.
