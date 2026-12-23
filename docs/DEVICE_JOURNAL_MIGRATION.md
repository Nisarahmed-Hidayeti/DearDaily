# Private-first local journal copy

## Product behavior

The browser-local journal remains a separate workspace. It stays available after sign-out and is never removed by registration, sign-in, account recovery, token refresh, cloud edits, or cloud deletion. Cloud entries continue to use the existing account-scoped cross-device sync. The one-time operation described here is a copy, not ongoing sync.

During email registration, a person with local entries may opt in to copy them to the new account after email verification. Existing-account sign-in and Google sign-in do not start this copy. An email confirmation opened on another device only verifies the account; the user returns to the original browser and explicitly continues there. Imported rows are private saved journal entries and are never published.

The migration preserves the fields currently supported by the guest editor and cloud journal: title, body, rich document formatting, date, category, mood (including an intentionally unset mood), tags, icon, preset cover, supported music metadata, and pin state/order. New entries do not default to Calm; existing saved Calm values are unchanged. The local update timestamp is stored as private ordering metadata and used by the journal-page cursor until a cloud edit occurs. The local editor has no guest upload path for private photos or audio. If older or externally-created local data contains uploaded photo or voice references, the migration rejects the entire first snapshot before uploading any entry and leaves the local records untouched. It does not rewrite private asset IDs into public IDs or drop an attachment.

## Lifecycle

1. When registration asks the user to copy or keep the journal local, the browser assigns it a stable random ID and HMAC key, then records the explicit choice. For an opt-in, it validates and snapshots the complete local draft collection under the same cross-tab lock used by guest edits; the displayed count must still match the snapshot. The key and all entry content remain in browser storage. Local entries embed the identity as a recovery aid; the identity/key are never copied to cloud journal rows.
2. Email signup supplies the journal ID and explicit choice in Supabase user metadata. An `auth.users` insert-time trigger records a private, user-bound intent. Metadata edits after signup, sign-in, recovery, or session restoration cannot create or change that stored intent.
3. The first account that verifies its email and has a matching signup-time intent atomically wins the server claim. Unverified signups do not reserve the journal, so an abandoned confirmation cannot lock local writing. Once an account wins, no later account can claim it. A keep-local choice also creates a permanent declined tombstone when that account is verified.
4. The browser validates every entry, creates a stable source-to-target map, and stores an exact durable snapshot locally before reserving the map server-side. Each target is inserted as a private saved entry, loaded back, compared with the snapshot, pinned if needed, and marked verified. Finishing is accepted only after the server confirms every mapped target. Lost insert responses are retried with the same target IDs; the existing `saveEntry` logic checks the exact committed row before treating a retry as success.
5. Once complete, the server receipt prevents repeat import. The temporary local migration snapshot is removed, but the local journal and a compact completion receipt remain. The account and browser copies then change independently.

```mermaid
flowchart TD
  A[Guest journal] --> B[Explicit email signup opt-in]
  B --> C[Insert-only signup intent]
  C --> D[Email verified]
  D --> E[Account-bound claim]
  E --> F[Durable local snapshot and server map]
  F --> G[Private insert, reread, pin, verify]
  G --> H[Server marks copy complete]
  H --> I[Independent local and cloud journals]
```

## Database/API contract

Migration `20261222000200_private_first_device_journal_copy.sql` adds three forced-RLS tables in the unexposed `deardaily_private` schema:

| RPC | Contract |
| --- | --- |
| `device_journal_migration_status(p_device_journal_id uuid)` | Authenticated and email-confirmed caller only. Returns only the caller's own `eligible`, `copying`, `complete`, or `declined` server state and manifest. Unverified intents are not exposed or treated as reservations. Never returns another account's receipt. |
| `claim_device_journal_migration(p_device_journal_id uuid, p_expected_count integer)` | Requires the verified caller's immutable signup intent. Advisory-locks the journal ID and creates an account-bound claim before upload. Repeated calls by that account are idempotent; other accounts are rejected. |
| `reserve_device_journal_migration_items(p_device_journal_id uuid, p_items jsonb)` | Reserves exactly `expected_count` source IDs, target UUIDs, HMAC fingerprints, timestamps, and pin state. An existing map cannot be replaced or changed. |
| `verify_device_journal_migration_item(p_device_journal_id uuid, p_source_entry_id uuid)` | Checks the exact private saved target belongs to the caller and its pin state matches before setting `verified`. The browser independently rereads and compares every supported draft field before calling it. |
| `finish_device_journal_migration(p_device_journal_id uuid)` | Atomically marks completion only when the exact expected number of manifest items and verified items exist. Returns a stable completion result on retry. |
| `private_journal_page_after_v2(..., after_updated_at timestamptz)` | Preserves existing owner-scoped page filters and sort modes while using the original local update timestamp for copied entries until a cloud row is edited. Existing `private_journal_page_after` remains available for older clients. |

The claim intentionally has no foreign key to `auth.users`: account deletion clears its account ID, expected count, and completion timestamp, then retains a retired random-device-ID tombstone so another account cannot re-import that local journal. It contains no journal content. The item-to-entry link also has no cascading foreign key; deleting a cloud entry must not erase its one-time migration receipt. Item rows are owner-readable under RLS and have no client write grants. All write RPCs are `SECURITY DEFINER` with an empty search path, explicit caller checks, revoked default execution, and authenticated-only execution.

No Edge Function or Storage migration is part of this feature. To add guest photo/audio transfer later, define a separate authenticated, quota-checked media-copy contract and verify byte hashes before linking private media to the copied entry. Do not loosen journal-media RLS or reuse public-story media IDs.

## Failure and recovery rules

- Browser refresh/closure: retry uses the same account-bound server map and locally saved snapshot. Cloud insert retries are idempotent. Local originals are not deleted.
- Local edits or deletion during a partial copy: the saved migration snapshot remains the source for unfinished targets; changed or deleted local originals are preserved/handled independently. Edits are reported to the user. No cloud edit is applied to local storage.
- Multiple tabs: Web Locks serialize local collection read-modify-write operations with each other, and a separate lock serializes migration-state changes. They intentionally do not block local writing during an account copy; transfer reads the approved immutable snapshot, then reports any source entries edited while copying. Browsers without Web Locks fail closed for either operation.
- Lost response after insert/verification/finish: query the stable target and server receipt; do not allocate a second target ID.
- Account switch: local and server account bindings reject resuming with another account.
- Pin quota: private cloud pins support up to 1000 entries. Manifest reservation checks the incoming pin set before entry uploads, and every pin is verified. Public profile pins keep their separate six-item limit.
- Unsupported/corrupt entry or browser quota: stop before upload when possible, retain all local content, show a specific retry/error state, and never claim completion.
- Cleared browser storage: server keeps the account reservation and mapping, but deliberately does not keep journal contents. The client cannot resume if the original content/snapshot is gone. There is no automatic reassignment or server-side recovery copy.

## Privacy limits

Guest text remains plaintext in `localStorage` and can be read by JavaScript running on the same origin or anyone with access to the same browser profile. The migration HMAC is an integrity fingerprint keyed locally, not encryption. The temporary snapshot temporarily duplicates entry text in browser storage and may hit browser quota; if it cannot be saved, no entry upload begins. Users on shared devices should not opt in unless they are comfortable leaving the original local journal on that device. Clearing site data can permanently remove guest writing and can make an incomplete migration unrecoverable.

## Verification

The synthetic acceptance test exercises the 37-entry lifecycle, formatting/metadata/music/pins, content reread, local edits during interrupted migration, idempotent retries, cloud deletions, extra local entries, Account B isolation, non-public status, and fail-closed attachment handling. The database pgTAP test checks intent creation, verified-account gating, ownership, manifest immutability, private-only targets, ordering metadata, completion, cloud deletion receipts, account deletion tombstone, and anonymous denial. These tests do not inspect or modify production journal rows.
