# Private-first device journal migration — release status

Updated 2026-12-23.

**Status: the production migrations are applied and verified; PR #263 remains open, and application deployment is pending.**

## Candidate

- PR: [#263 — Private-first local journal copy on first verified signup](https://github.com/Nisarahmed-Hidayeti/DearDaily/pull/263)
- Candidate code head before this status-document update: `03a92930791e260536f53c8a6a671b27db459897`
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
| Exact-head GitHub verify run [#751](https://github.com/Nisarahmed-Hidayeti/DearDaily/actions/runs/51351451401) | **PASS** |
| Exact-head CodeQL [#209](https://github.com/Nisarahmed-Hidayeti/DearDaily/actions/runs/51351451243) and dependency review [#149](https://github.com/Nisarahmed-Hidayeti/DearDaily/actions/runs/51351451416) | **PASS** |
| Route/viewport matrix | **PASS** — 242 records, zero failures |
| Offline recovery | **PASS** — Chromium, Firefox and WebKit |
| Isolated Supabase database suite | **PASS** — 28 SQL files, 811 pgTAP tests |
| Registration, MFA/comments, voice, profile-image and private-media checks | **PASS** — synthetic CI accounts and data |

No test used production account data or private journal content.

## Production state and release gates

The owner verified the linked production project and ran `npx supabase db push --linked --include-all --dry-run`. It listed exactly the three expected migrations and no roles or seed files. The owner then applied those three migrations through the linked CLI; the command completed successfully. A subsequent `npx supabase migration list --linked` showed every local migration matched in the remote ledger, including `20261215000100`, `20261222000100`, and `20261222000200`. The migration ledger is synchronized. No application code has been merged or deployed yet.

The owner completed a Dec 23 encrypted database/Auth and Storage backup before applying these schema migrations. Isolated RAM restore passed for 29 objects across four buckets, with 28 application media references resolving; the snapshots were 13 seconds apart. Both local SHA-256 checks passed. After explicit approval, all four archive/sidecar files were uploaded to the private DearDaily Drive folder. Drive marked them unshared and reported file sizes and MD5 checksums matching local files. The migrations add MFA and private device-journal copy protections; the journal copy itself occurs only after a future verified signup choice. The backup remains a recovery point for its snapshot time, not a snapshot of any later writes.

The authenticated owner terminal connector remains unavailable to this agent, but the owner ran the CLI commands and supplied the successful application and ledger output. The linked project was `deardaily-dev` / production.

The remaining release work is to rerun required checks for this documentation-only commit, merge PR #263, then verify the main deployment commit and live routes. The `web-v1.2.0` tag/release was not created; the repository's version boundary remains unchanged. No merge of PR #263 or application deployment has occurred.

## Rollback notes

Do not manually drop the migration tables or receipts after copies exist; that can remove retry and ordering state. If the frontend must be reverted, preserve the additive copy tables/receipts and make any schema change with a reviewed forward migration. Restore production only from a verified coordinated database/Auth plus Storage recovery point; do not restore an older snapshot over newer live writes.

## References

- `docs/DEVICE_JOURNAL_MIGRATION.md` — lifecycle, RPC contract, privacy and recovery limits.
- `supabase/migrations/20261222000200_private_first_device_journal_copy.sql` — signup intent, claims, manifest, verification, pins, ordering and access controls.
- `supabase/tests/database/device_journal_migration.test.sql` — synthetic lifecycle and permission checks.
- [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
- [Supabase CLI `db push`](https://supabase.com/docs/reference/cli/supabase-db-push)
