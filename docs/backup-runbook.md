# Production backup and isolated restore

## Latest owner-reported recovery and off-device verification — 2026-12-23

The owner ran the complete backup and isolated restore workflow. The encrypted database/Auth archive was restored into isolated RAM-only PostgreSQL, and the corresponding media set matched:

- Database/Auth archive: `deardaily-database-20261223T132904Z.tar.gpg`
- Database/Auth SHA-256: `3a4d9babec820ef41038b89a85e871966988014e668c4db1641a0eefa06d1ce7`
- Storage archive: `deardaily-media-20261223T132917Z.tar.gpg`
- Storage SHA-256: `fa2d19e00afbf9ae1763803d18e2bd8767da944c9f574c8cf41ffb238240ba0d`
- Isolated restore: 29 objects across four buckets; database-only and media-only counts were zero.
- Application media references: 28 checked; none were missing from database metadata or the media archive.
- The media snapshot was 13 seconds later than the database/Auth snapshot. This is a closely coordinated pair, not an atomic snapshot.
- The owner-reported run returned `CROSS_ARCHIVE_RESTORE=PASS` and `SNAPSHOT_OBJECT_SET=MATCH`.

Both local SHA-256 sidecars were checked. After explicit approval, the two encrypted archives and both sidecars were copied to the private DearDaily Google Drive folder. Drive reported all four items as unshared, and each remote file size and MD5 checksum matched its local counterpart. The encrypted Drive files were not downloaded and independently rehashed after upload. The GPG passphrase was not uploaded or recorded here.

This recovery point describes the data at the snapshot times. If production writes occurred afterward, create a newer coordinated pair and verify its isolated restore before a high-risk production change.


## Latest independently documented recovery rehearsal — 2026-12-04

The owner created encrypted local backups and ran the full restoration rehearsal
using a network-disabled Supabase PostgreSQL 17.11 stack with its database on
RAM-backed storage. The existing archives were reused; no repeat export was made.

- Database/Auth archive: `deardaily-database-20261204T162619Z.tar.gpg`
- Storage media archive: `deardaily-media-20261204T162705Z.tar.gpg`
- Media: 13 objects in 4 buckets, 6,796,284 bytes; all per-object SHA-256 checks
  passed.
- Database-to-media consistency: all 13 Storage metadata records matched the
  archive and all 13 application references resolved. The snapshots were 46
  seconds apart, with the media snapshot later; this is close in time but is not
  an atomic snapshot.
- Isolated checks: Auth and application restoration, managed-role/grant
  compatibility, RLS privacy checks, and synthetic restore compatibility passed.
  Results included `CROSS_ARCHIVE_RESTORE=PASS`,
  `SNAPSHOT_OBJECT_SET=MATCH`, and `DATABASE_AUTH_PERMISSION_RESTORE=PASS`.
- The temporary restore stack was removed. The encrypted source archives were
  left unchanged, and no private row text, object names, or credentials were
  displayed.

The database dump used `--no-owner`; restored objects therefore had the isolated
`supabase_admin` owner. Original per-object owners and excluded role password
hashes were not verified. This is an isolated recovery rehearsal, not a production
restore. The project has no managed backup retention on its verified Free plan.
Keep an owner-controlled second encrypted copy outside this laptop before relying
on these archives as disaster recovery.

## Historical December 20 recovery point

The owner reported that the December 20 encrypted database and media archives
were restored in isolation, with `CROSS_ARCHIVE_RESTORE=PASS`,
`SNAPSHOT_OBJECT_SET=MATCH`, database/Auth restoration passing, and all 29 media
objects across four buckets matching their SHA-256 checksums. This result was
reported by the owner; it was not independently repeated as part of this
repository security run.

On December 22, read-only checks confirmed that the matching December 20
database and media archives and both checksum files are present in the local
backup directory and the owner's private Google Drive folder. Google Drive
reported the files as not shared and retained the older December 15 and December
4 backup pairs. The local archives are owner-readable only, identified as
AES-256 encrypted OpenPGP data, and both local `sha256sum -c` checks passed. The
Drive checksum file contents exactly match the local checksum files, and Drive
archive sizes match the local archives. The encrypted Drive archive bytes were
not downloaded and rehashed in this review, so the remote object digests were
not independently recomputed. No backup was modified.

## Repeat the backup safely

The owner-run scripts are outside the repository at `$HOME/Backups/DearDaily`.
They stage temporary exports in RAM-backed storage, encrypt archives locally with
GPG, verify checksums, and avoid printing private contents. Use the one shared
GPG phrase saved in the owner’s password manager; never pass it in a command,
commit, environment file, or chat message.

Run the database and Auth export only when intentionally creating a new recovery
point. Run the Storage media export for the same recovery window. Then verify the
decrypted archives and perform a complete isolated restoration before replacing
the last known-good recovery point. Never point restore tooling at production.

The database password, Supabase API key, and GPG phrase are separate credentials.
Enter each only at the private prompt that identifies it. Do not repeat exports
just because a restore test failed: preserve the existing archives and repair the
isolated restore procedure first.

### API key compatibility

The owner-run Storage exporter accepts the legacy `service_role` JWT or a new
`sb_secret_` API key. It always sends the key in `apikey`; it sends
`Authorization: Bearer` only for the legacy JWT. New secret keys are opaque and
must not be treated as JWTs. This compatibility change does not create or activate
a new key, alter any hosted configuration, or deactivate the legacy key. The
project's Edge Functions and other backend clients still need a separately tested
migration before any legacy key can be retired. See [Supabase's API key migration
guide](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).

## Operational gaps

- The two verified snapshots are not transactionally coordinated. A future
  recovery point should minimize the interval and compare the database object set
  with Storage again before it is treated as a recovery point.
- A private off-device copy is present in Google Drive, but no scheduled backup,
  documented retention policy, or recurring restore drill has been established.
  Do not claim those protections are active.
- On December 5 the production migration ledger was reconciled and independently
  verified at 30 tracked migrations. Review the live ledger and migration diff
  before any further migration. Never reset production.
- At the start of each maintenance cycle and before a high-risk production change,
  select a coordinated window for both archives, check both checksums, reconcile
  the database and media object sets, and copy the encrypted pair and checksums
  to owner-controlled off-device storage. Keep the last verified pair until a
  replacement has passed isolated checks. Verify off-device copies by checksum
  and keep the decryption phrase separate.
