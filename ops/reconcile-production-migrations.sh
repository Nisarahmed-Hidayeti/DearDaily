#!/usr/bin/env bash
# Reconcile the verified pre-December schema, apply the two pending migrations,
# and restore only stories owned by the visible @ahmedhidayeti profile.
# Run interactively from a trusted terminal. Never record the database password.
set -Eeuo pipefail
set +x
umask 077

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"
[[ -t 0 && -t 1 ]] || { printf '%s\n' 'A trusted interactive terminal is required.' >&2; exit 2; }
[[ -f supabase/migrations/20261202000100_story_byline_recovery.sql &&
   -f supabase/migrations/20261203000100_legacy_private_journal_activity.sql ]] || exit 2
command -v npx >/dev/null
readonly pg_bin="$HOME/.local/opt/deardaily-postgresql-18/usr/bin/psql"
[[ -x "$pg_bin" ]] || { printf '%s\n' 'Prepared PostgreSQL client is missing.' >&2; exit 2; }
export LD_LIBRARY_PATH="$HOME/.local/opt/deardaily-postgresql-18/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

readonly pool_host='aws-1-eu-west-3.pooler.supabase.com'
readonly pool_user='postgres.tauqionxprutoahymjgu'
readonly db_url="postgresql://${pool_user}@${pool_host}:5432/postgres?sslmode=require"
stage="$(mktemp -d /dev/shm/deardaily-migration.XXXXXXXX)"
chmod 700 "$stage"
cleanup() {
  if [[ -f "$stage/pgpass" ]]; then : > "$stage/pgpass"; unlink "$stage/pgpass"; fi
  rmdir "$stage"
}
trap cleanup EXIT

printf '%s\n' 'Supabase database password (hidden; not the API key or GPG passphrase):'
IFS= read -r -s database_password
printf '\n'
[[ -n "$database_password" ]] || { printf '%s\n' 'No password entered.' >&2; exit 2; }
escaped_password="${database_password//\\/\\\\}"
escaped_password="${escaped_password//:/\\:}"
printf '%s:5432:postgres:%s:%s\n' "$pool_host" "$pool_user" "$escaped_password" > "$stage/pgpass"
chmod 600 "$stage/pgpass"
unset database_password escaped_password
export PGPASSFILE="$stage/pgpass" PGSSLMODE=require PGCONNECT_TIMEOUT=20

sql() { "$pg_bin" "$db_url" --no-password --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 "$@"; }

printf '%s\n' 'Checking the production database and migration preconditions…'
preflight="$(sql --command="
select concat_ws('|',
  (select count(*) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','deardaily_private') and c.relkind in ('r','p') and a.attnum>0 and not a.attisdropped),
  (select count(*) from pg_constraint co join pg_class c on c.oid=co.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','deardaily_private')),
  (select count(*) from pg_policies where schemaname in ('public','deardaily_private')),
  (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','deardaily_private') and p.prokind='f'),
  (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','deardaily_private') and not t.tgisinternal),
  to_regclass('supabase_migrations.schema_migrations') is null,
  to_regclass('deardaily_private.public_story_attribution_intent') is null,
  to_regprocedure('public.restore_my_public_story_byline(uuid)') is null,
  position('status=''saved''' in regexp_replace(pg_get_functiondef('public.private_journal_overview(date,date)'::regprocedure),'[[:space:]]+','','g'))>0
);")"
[[ "$preflight" == '157|132|24|63|26|true|true|true|true' ]] || {
  printf 'MIGRATION_BLOCKED: production schema/history changed (fingerprint %s). No changes made.\n' "$preflight" >&2
  exit 3
}

mapfile -t historical_versions < <(find supabase/migrations -maxdepth 1 -type f -name '*.sql' -printf '%f\n' | cut -d_ -f1 | grep -Ev '^(20261202000100|20261203000100)$' | sort)
[[ "${#historical_versions[@]}" == 28 ]] || { printf '%s\n' 'MIGRATION_BLOCKED: unexpected migration file set.' >&2; exit 3; }

printf '%s\n' 'Repairing history for 28 migrations whose effects were independently compared with production…'
npx supabase migration repair --status applied --db-url "$db_url" --yes "${historical_versions[@]}" >/dev/null
history_count="$(sql --command='select count(*) from supabase_migrations.schema_migrations')"
[[ "$history_count" == 28 ]] || { printf 'MIGRATION_BLOCKED: history count is %s; pending SQL was not run.\n' "$history_count" >&2; exit 3; }

printf '%s\n' 'Checking that only the two expected migrations are pending…'
dry_run="$(npx supabase db push --db-url "$db_url" --skip-vault --dry-run --yes 2>&1)"
[[ "$dry_run" == *'20261202000100_story_byline_recovery.sql'* &&
   "$dry_run" == *'20261203000100_legacy_private_journal_activity.sql'* ]] || {
  printf '%s\n' 'MIGRATION_BLOCKED: dry run did not show exactly the expected pending migrations.' >&2
  exit 3
}
printf '%s\n' 'Applying the reviewed byline and legacy activity migrations…'
npx supabase db push --db-url "$db_url" --skip-vault --yes >/dev/null

postflight="$(sql --command="select concat_ws('|',
  (select count(*) from supabase_migrations.schema_migrations),
  to_regclass('deardaily_private.public_story_attribution_intent') is not null,
  to_regprocedure('public.restore_my_public_story_byline(uuid)') is not null,
  position('status=''saved''' in regexp_replace(pg_get_functiondef('public.private_journal_overview(date,date)'::regprocedure),'[[:space:]]+','','g'))=0
)")"
[[ "$postflight" == '30|true|true|true' ]] || { printf 'MIGRATION_BLOCKED: postflight %s; attribution was not changed.\n' "$postflight" >&2; exit 3; }
printf '%s\n' 'MIGRATIONS_PASS: 30 tracked, including two newly applied production changes.'

printf '%s\n' 'Restoring attribution for stories owned by the one visible @ahmedhidayeti profile…'
sql --command="
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do \$\$ begin
  if (select count(*) from public.public_profiles where username='ahmedhidayeti' and visible) <> 1 then
    raise exception 'Verified visible owner profile is unavailable';
  end if;
  if (select count(*) from public.public_stories s join public.public_profiles p on p.user_id=s.user_id where p.username='ahmedhidayeti') <> 26
     or (select count(*) from public.public_stories s join public.public_profiles p on p.user_id=s.user_id where p.username='ahmedhidayeti' and s.public_username is null) <> 25 then
    raise exception 'Owner story counts changed since the verified ownership check';
  end if;
end \$\$;
update public.public_stories s set public_username='ahmedhidayeti'
from public.public_profiles p
where p.username='ahmedhidayeti' and p.visible and s.user_id=p.user_id and s.public_username is null;
commit;
select concat_ws('|',
  (select count(*) from public.public_stories s join public.public_profiles p on p.user_id=s.user_id where p.username='ahmedhidayeti'),
  (select count(*) from public.public_stories s join public.public_profiles p on p.user_id=s.user_id where p.username='ahmedhidayeti' and s.public_username='ahmedhidayeti'),
  (select count(*) from public.public_stories s join public.public_profiles p on p.user_id=s.user_id where p.username='ahmedhidayeti' and s.public_username is null)
);" | tail -1 | awk -F'|' '{printf "ATTRIBUTION_RESULT owned=%s attributed=%s anonymous=%s\n",$1,$2,$3}'
