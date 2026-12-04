# Production backup and isolated restore

## Current local preparation

The owner-run backup kit is kept outside the repository at `$HOME/Backups/DearDaily`.
It writes the final backup only as a GPG AES-256 encrypted archive. Temporary database
exports are staged under `/dev/shm` (RAM-backed storage) and removed on exit. The
system's swap is zram, and the repository remains free of backup data and credentials.

The host did not have PostgreSQL client utilities. PostgreSQL 18.7 client/server
binaries were downloaded from the configured CachyOS package mirror, verified against
the CachyOS signing key, and extracted to `$HOME/.local/opt/deardaily-postgresql-18`;
they were not installed system-wide. `pg_dump --version` and a disposable, local,
RAM-backed PostgreSQL start/query/stop check passed. No production connection was made.

## First export: Database and Auth

The private `backup-database.sh` prompts for the database password without echoing it,
stores it only in a mode-0600 temporary libpq password file in `/dev/shm`, and invokes
`pg_dump` against the IPv4 session pooler. The full database custom archive includes
application data, Auth tables and Storage metadata. It also records non-content counts
for `auth.users`, `public.journal_entries`, `public.public_stories`, and `storage.objects`.
An encrypted database-only backup is a partial backup until the Storage object export
and isolated restore have both succeeded.

Before encryption, the script attempts to restore the complete database and role dump
into a fresh PostgreSQL cluster under `/dev/shm`. It uses no production target and
reports a blocked restore if Supabase-managed extensions prevent a faithful local restore.
The test cluster is stopped before the script exits.

No password is embedded in the script, repository, command arguments, shell history,
or output. Run it from a trusted local terminal, not from a shared log or chat:

```bash
bash "$HOME/Backups/DearDaily/backup-database.sh"
```

The script asks for the database password and a new GPG archive passphrase privately.
The archive passphrase must be saved in the owner's password manager; it cannot be
recovered if lost. Do not send either secret to an assistant or put them in a command.

## Remaining backup stages

1. Export every Storage bucket and object through the read-only Storage API to a
   separate RAM-backed staging area; record bucket/key, byte count, MIME type and
   SHA-256 inside the separately encrypted Storage archive.
2. Verify the archive checksum, GPG decryption, database archive TOC, Auth and app-table
   presence, Storage object count and per-object hashes.
3. Restore the database to a separate isolated environment, never the production URL;
   compare only aggregate counts and hashes, and verify authorization using synthetic
   accounts. Do not replay migrations on production as part of restoration.
4. Mark backup readiness complete only after the isolated restore succeeds. Store the
   encrypted archive outside the repository and keep a second owner-controlled copy.

The Supabase project is on its Free plan and shows no managed backups. No production
database export, object export, or isolated restore has yet been performed.
