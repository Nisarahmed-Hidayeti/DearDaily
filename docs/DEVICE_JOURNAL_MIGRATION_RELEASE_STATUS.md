# Private-first device journal migration — release status

Updated 2026-12-23.

**Status: the combined security and guest-copy candidate is verified in CI; production migration and deployment are still pending.** PR #263 is open and non-draft. The production database and application deployment were not changed.

## Candidate

- PR: [#263 — Private-first local journal copy on first verified signup](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/263)
- Exact combined head: `0d8f05e08b45b63620d9a2bfce7e9342eae014e2`
- Base: `main` at `755798fe3001bc8ba36accd69d3d1c340a92e995`
- PR #262 MFA/backend security work is merged into that base; the combined PR retains it.
- PR #264 is a separate guest-copy implementation with the same migration timestamp as #263. Do not merge both.

## Product and safety behavior

- Private journaling remains primary. Browser-local guest entries stay independent and readable after account sign-out.
- On first email-verified signup, users can opt into one copy to that new account. The original local entries are not changed or deleted; cloud edits and deletions do not change the local originals.
- Existing-account sign-in, OAuth, password recovery, session restore and token refresh cannot claim or copy the guest journal.
- Stable source-to-target IDs, a private HMAC-backed manifest, retry checks, content verification and pin/order preservation protect against duplicate or partial imports.
- Imported entries remain private and are never published automatically.
- Guest photo/voice attachments pause the copy safely because this flow has no media-copy contract; local originals remain available.
- The MFA step-up protections cover private account data, comments, media and owner/moderator operations.

## Verification

| Check | Result |
| --- | --- |
| Local unit suite | **PASS** — 541 tests across 106 files |
| TypeScript, ESLint, production build | **PASS** |
| Exact-head GitHub verify run [#750](https://github.com/Nisarahmed-Hidayeti/DearDaily/actions/runs/51348081588) | **PASS** |
| Exact-head CodeQL [#208](https://github.com/Nisarahmed-Hidayeti/DearDaily/actions/runs/51348081565) and dependency review [#148](https://github.com/Nisarahmed-Hidayeti/DearDaily/actions/runs/51348081479) | **PASS** |
| Route/viewport matrix | **PASS** — 242 records, zero failures |
| Offline recovery | **PASS** — Chromium, Firefox and WebKit |
| Isolated Supabase database suite | **PASS** — 28 SQL files, 811 pgTAP tests |
| Registration, MFA/comments, voice, profile-image and private-media checks | **PASS** — synthetic CI accounts and data |

No test used production account data or private journal content.

## Production state and release gates

A read-only Supabase Dashboard check shows the production migration ledger ends at `20261219000100`. The three migrations in this candidate that are not yet live are:

1. `20261215000100_require_step_up_for_mfa_accounts.sql`
2. `20261222000100_mfa_private_comment_step_up.sql`
3. `20261222000200_private_first_device_journal_copy.sql`

The first is timestamped before an already-applied migration, so the final linked migration list and dry run must be checked with the owner CLI. Do not guess the ledger, mark migrations applied without running them, or apply the SQL through the remote Dashboard editor. Supabase documents that remote SQL editor changes bypass migration history and can make `db push` fail.

The owner completed a Dec 23 encrypted database/Auth and Storage backup. Isolated RAM restore passed for 29 objects across four buckets, with 28 application media references resolving; the snapshots were 13 seconds apart. Both local SHA-256 checks passed. After explicit approval, all four archive/sidecar files were uploaded to the private DearDaily Drive folder. Drive marked them unshared and reported file sizes and MD5 checksums matching local files. Create a newer backup before migration if production writes occurred after that snapshot.

The current agent session cannot reach the authenticated owner terminal: terminal/worktree connector attempts failed, and this workspace has no Supabase CLI login. Nothing was migrated or deployed.

Once the authenticated owner CLI is connected:

1. Verify the linked target is the expected production project and run `npx supabase migration list --linked`.
2. Run `npx supabase db push --linked --include-all --dry-run`. Confirm it lists exactly the three migrations above and no unplanned roles, seed files or other changes. Stop if the result differs.
3. Apply through the CLI only after that exact dry run, then verify the migration ledger and run authenticated production smoke checks for signup, copy/no-copy, account switching, MFA step-up and recovery. If production has changed since the backup, create and verify a newer pair first.
4. Merge/deploy only after migration and production checks pass. Verify the deployed commit and live routes afterward.

The `web-v1.2.0` tag/release was not created. The repository release boundary remains unchanged. No hosted migration, production settings change, tag, merge of PR #263, or production deployment has occurred.

## Rollback notes

Do not manually drop the migration tables or receipts after copies exist; that can remove retry and ordering state. If the frontend must be reverted, preserve the additive copy tables/receipts and make any schema change with a reviewed forward migration. Restore production only from a verified coordinated database/Auth plus Storage recovery point; do not restore an older snapshot over newer live writes.

## References

- `docs/DEVICE_JOURNAL_MIGRATION.md` — lifecycle, RPC contract, privacy and recovery limits.
- `supabase/migrations/20261222000200_private_first_device_journal_copy.sql` — signup intent, claims, manifest, verification, pins, ordering and access controls.
- `supabase/tests/database/device_journal_migration.test.sql` — synthetic lifecycle and permission checks.
- [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
- [Supabase CLI `db push`](https://supabase.com/docs/reference/cli/supabase-db-push)
