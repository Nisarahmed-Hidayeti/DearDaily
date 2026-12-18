# Production backup and isolated restore

## Latest verified recovery rehearsal — 2026-12-04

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
- No scheduled backup, off-device retention, or recurring restore drill has been
  established. Do not claim those protections are active.
- On December 5 the production migration ledger was reconciled and independently
  verified at 30 tracked migrations. Review the live ledger and migration diff
  before any further migration. Never reset production.
- At the start of each maintenance cycle and before a high-risk production change,
  select a coordinated window for both archives, check both checksums, reconcile
  the database and media object sets, and copy the encrypted pair and checksums
  to owner-controlled off-device storage. Keep the last verified pair until a
  replacement has passed isolated checks. Verify off-device copies by checksum
  and keep the decryption phrase separate.
