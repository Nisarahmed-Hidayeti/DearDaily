-- A browser-local journal is copied only after an explicit email-signup choice.
-- The original browser records are never moved or deleted, and this migration
-- never creates a public-story snapshot.

create table deardaily_private.device_journal_signup_intents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  device_journal_id uuid not null,
  copy_requested boolean not null,
  created_at timestamptz not null default clock_timestamp()
);
create index device_journal_signup_intents_device
  on deardaily_private.device_journal_signup_intents(device_journal_id);

create table deardaily_private.device_journal_migration_claims (
  device_journal_id uuid primary key,
  -- The account binding is cleared on account deletion, while a small retired
  -- tombstone prevents a later account from claiming the same browser journal.
  user_id uuid,
  expected_count integer check (expected_count is null or expected_count between 1 and 1000),
  state text not null check (state in ('eligible','copying','complete','declined','retired')),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  check ((state in ('eligible','declined','retired') and expected_count is null)
      or (state in ('copying','complete') and expected_count between 1 and 1000)),
  check ((state='retired' and user_id is null)
      or (state<>'retired' and user_id is not null))
);

create table deardaily_private.device_journal_migration_items (
  device_journal_id uuid not null references deardaily_private.device_journal_migration_claims(device_journal_id),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_entry_id uuid not null,
  target_entry_id uuid not null unique,
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  source_updated_at timestamptz,
  source_pinned_at timestamptz,
  pinned boolean not null,
  verified boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  primary key (device_journal_id, source_entry_id),
  unique (device_journal_id, target_entry_id)
);
create index device_journal_migration_items_owner
  on deardaily_private.device_journal_migration_items(user_id);

alter table deardaily_private.device_journal_signup_intents enable row level security;
alter table deardaily_private.device_journal_signup_intents force row level security;
alter table deardaily_private.device_journal_migration_claims enable row level security;
alter table deardaily_private.device_journal_migration_claims force row level security;
alter table deardaily_private.device_journal_migration_items enable row level security;
alter table deardaily_private.device_journal_migration_items force row level security;
revoke all on deardaily_private.device_journal_signup_intents,
  deardaily_private.device_journal_migration_claims,
  deardaily_private.device_journal_migration_items from public, anon, authenticated;

-- If the concurrent MFA migration is present, reuse its policy. Until then,
-- independently require AAL2 for users who have an enrolled verified factor.
create function deardaily_private.require_device_journal_mfa()
returns void language plpgsql stable security definer set search_path = ''
as $$
declare allowed boolean;
begin
  if pg_catalog.to_regprocedure('public.deardaily_mfa_gate_satisfied()') is not null then
    execute 'select public.deardaily_mfa_gate_satisfied()' into allowed;
    if not coalesce(allowed,false) then
      raise exception 'Additional verification required' using errcode='42501';
    end if;
  elsif exists(select 1 from auth.mfa_factors f
      where f.user_id=auth.uid() and f.status='verified')
      and coalesce(auth.jwt()->>'aal','aal1') not in ('aal2','aal3') then
    raise exception 'Additional verification required' using errcode='42501';
  end if;
end;
$$;
revoke all on function deardaily_private.require_device_journal_mfa() from public,anon,authenticated;

-- This trigger reads user metadata once, on the actual auth.users INSERT. It
-- binds the explicit choice to that user. Sign-in, refresh, recovery and later
-- user-metadata edits never create or change the intent.
create function deardaily_private.record_device_journal_signup()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  requested_id uuid;
  requested_copy boolean;
  first_confirmation boolean;
  intent deardaily_private.device_journal_signup_intents%rowtype;
begin
  if tg_op='INSERT' then
    if pg_catalog.jsonb_typeof(new.raw_user_meta_data) is distinct from 'object' then
      return new;
    end if;
    begin
      requested_id := nullif(new.raw_user_meta_data->>'deardaily_device_journal_id','')::uuid;
    exception when invalid_text_representation then
      return new;
    end;
    if requested_id is null or new.raw_user_meta_data->'deardaily_copy_local_journal' not in ('true'::jsonb,'false'::jsonb) then
      return new;
    end if;
    requested_copy := (new.raw_user_meta_data->>'deardaily_copy_local_journal')::boolean;
    insert into deardaily_private.device_journal_signup_intents(user_id,device_journal_id,copy_requested)
      values(new.id,requested_id,requested_copy)
      on conflict(user_id) do nothing;
  end if;

  -- The first verified account, not the first unverified signup, wins. The
  -- primary key arbitrates simultaneous confirmation events atomically.
  if tg_op='INSERT' then
    first_confirmation := new.email_confirmed_at is not null;
  else
    first_confirmation := new.email_confirmed_at is not null
      and old.email_confirmed_at is null;
  end if;
  if first_confirmation then
    select * into intent from deardaily_private.device_journal_signup_intents i
      where i.user_id=new.id;
    if found then
      insert into deardaily_private.device_journal_migration_claims(
        device_journal_id,user_id,expected_count,state
      ) values (
        intent.device_journal_id,new.id,null,
        case when intent.copy_requested then 'eligible' else 'declined' end
      ) on conflict(device_journal_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function deardaily_private.record_device_journal_signup() from public,anon,authenticated;
create trigger record_device_journal_signup
  after insert or update of email_confirmed_at on auth.users
  for each row execute function deardaily_private.record_device_journal_signup();

-- Keep the one-time anti-reassignment receipt without retaining a deleted
-- account identifier or migration count. Entry mappings and signup intent rows
-- continue to cascade with auth.users.
create function deardaily_private.retire_deleted_device_journal_claims()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update deardaily_private.device_journal_migration_claims
  set user_id=null, expected_count=null, state='retired', completed_at=null
  where user_id=old.id;
  return old;
end;
$$;
revoke all on function deardaily_private.retire_deleted_device_journal_claims() from public,anon,authenticated;
create trigger retire_deleted_device_journal_claims
  before delete on auth.users
  for each row execute function deardaily_private.retire_deleted_device_journal_claims();

-- New entries may intentionally have no mood. Older saved entries retain their
-- existing mood values, including Calm; no existing row is rewritten.
alter table public.journal_entries alter column mood drop default;
alter table public.journal_entries alter column mood drop not null;
alter table public.journal_entries drop constraint journal_entries_mood_check;
alter table public.journal_entries add constraint journal_entries_mood_check
  check (mood is null or mood in (
    'Calm','Happy','Reflective','Low','Grateful','Hopeful','Excited','Proud',
    'Energized','Content','Tired','Anxious','Overwhelmed','Lonely','Frustrated','Mixed'
  ));

-- Explicitly grant only read access to the owner-scoped ordering metadata used
-- by the existing private journal page RPC. The schema remains outside the
-- exposed PostgREST schemas; there are no direct write grants.
grant usage on schema deardaily_private to authenticated;
grant select(device_journal_id,user_id,source_entry_id,target_entry_id,
  source_updated_at,source_pinned_at,pinned,verified)
  on deardaily_private.device_journal_migration_items to authenticated;
create policy device_journal_items_read_own
on deardaily_private.device_journal_migration_items for select to authenticated
using (user_id = (select auth.uid()));

create function public.claim_device_journal_migration(
  p_device_journal_id uuid,
  p_expected_count integer
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  claim deardaily_private.device_journal_migration_claims%rowtype;
  intent deardaily_private.device_journal_signup_intents%rowtype;
  confirmed boolean;
begin
  if caller is null then raise exception 'Sign in required' using errcode='42501'; end if;
  perform deardaily_private.require_device_journal_mfa();
  select u.email_confirmed_at is not null into confirmed from auth.users u where u.id=caller;
  if not coalesce(confirmed,false) then
    raise exception 'Verified email required' using errcode='42501';
  end if;
  if p_expected_count is null or p_expected_count < 1 or p_expected_count > 1000 then
    raise exception 'Unsupported journal size' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_device_journal_id::text,914227)
  );
  select * into intent from deardaily_private.device_journal_signup_intents i
    where i.user_id=caller and i.device_journal_id=p_device_journal_id for share;
  if not found or not intent.copy_requested then
    raise exception 'No explicit copy approval for this verified signup' using errcode='42501';
  end if;
  select * into claim from deardaily_private.device_journal_migration_claims c
    where c.device_journal_id=p_device_journal_id for update;
  if not found or claim.user_id is distinct from caller then
    raise exception 'Local journal is reserved for another verified account' using errcode='42501';
  end if;
  if claim.state='eligible' then
    update deardaily_private.device_journal_migration_claims
      set state='copying',expected_count=p_expected_count
      where device_journal_id=p_device_journal_id and user_id=caller;
    claim.state := 'copying';
    claim.expected_count := p_expected_count;
  elsif claim.state in ('copying','complete') then
    if claim.expected_count is distinct from p_expected_count then
      raise exception 'Reserved entry count cannot change' using errcode='23505';
    end if;
  else
    raise exception 'This journal was explicitly kept local' using errcode='42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'state',claim.state,'expected_count',claim.expected_count
  );
end;
$$;

create function public.device_journal_migration_status(p_device_journal_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  claim deardaily_private.device_journal_migration_claims%rowtype;
  confirmed boolean;
begin
  if caller is null then raise exception 'Sign in required' using errcode='42501'; end if;
  perform deardaily_private.require_device_journal_mfa();
  select u.email_confirmed_at is not null into confirmed from auth.users u where u.id=caller;
  if not coalesce(confirmed,false) then
    raise exception 'Verified email required' using errcode='42501';
  end if;
  select * into claim from deardaily_private.device_journal_migration_claims c
    where c.device_journal_id=p_device_journal_id and c.user_id=caller;
  if not found then raise exception 'Migration unavailable' using errcode='42501'; end if;
  return pg_catalog.jsonb_build_object(
    'state',claim.state,
    'account_id',claim.user_id,
    'expected_count',claim.expected_count,
    'items',coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'source_entry_id',i.source_entry_id,
        'target_entry_id',i.target_entry_id,
        'source_hash',i.source_hash,
        'source_updated_at',i.source_updated_at,
        'source_pinned_at',i.source_pinned_at,
        'pinned',i.pinned,
        'verified',i.verified
      ) order by i.source_entry_id)
      from deardaily_private.device_journal_migration_items i
      where i.device_journal_id=p_device_journal_id and i.user_id=caller
    ),'[]'::jsonb)
  );
end;
$$;

create function public.reserve_device_journal_migration_items(
  p_device_journal_id uuid,
  p_items jsonb
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  claim deardaily_private.device_journal_migration_claims%rowtype;
  item record;
  existing deardaily_private.device_journal_migration_items%rowtype;
  requested_pins integer;
  current_pins integer;
begin
  if caller is null then raise exception 'Sign in required' using errcode='42501'; end if;
  perform deardaily_private.require_device_journal_mfa();
  select * into claim from deardaily_private.device_journal_migration_claims c
  where c.device_journal_id=p_device_journal_id and c.user_id=caller for update;
  if not found or claim.state<>'copying' then
    raise exception 'Migration reservation unavailable' using errcode='42501';
  end if;
  if pg_catalog.jsonb_typeof(p_items) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_items)<>claim.expected_count then
    raise exception 'Migration manifest count mismatch' using errcode='22023';
  end if;
  -- Serialize the preflight with ordinary private pin changes. A migration
  -- that cannot preserve the complete pin set must stop before any upload.
  perform pg_catalog.pg_advisory_xact_lock(1752621,pg_catalog.hashtext(caller::text));
  select count(*)::integer into current_pins
    from public.private_journal_pins p where p.user_id=caller;
  select count(*)::integer into requested_pins
    from pg_catalog.jsonb_to_recordset(p_items) as x(pinned boolean)
    where x.pinned is true;
  if current_pins + requested_pins > 1000 then
    raise exception 'Not enough private pin capacity for this complete copy' using errcode='54000';
  end if;
  for item in
    select * from pg_catalog.jsonb_to_recordset(p_items) as x(
      source_entry_id uuid,
      target_entry_id uuid,
      source_hash text,
      source_updated_at timestamptz,
      source_pinned_at timestamptz,
      pinned boolean
    )
  loop
    if item.source_entry_id is null or item.target_entry_id is null
       or item.source_hash !~ '^[0-9a-f]{64}$'
       or item.source_updated_at is null or item.pinned is null then
      raise exception 'Invalid migration manifest item' using errcode='22023';
    end if;
    if exists(select 1 from public.journal_entries e where e.id=item.target_entry_id) then
      raise exception 'Target entry ID is already in use' using errcode='23505';
    end if;
    insert into deardaily_private.device_journal_migration_items(
      device_journal_id,user_id,source_entry_id,target_entry_id,
      source_hash,source_updated_at,source_pinned_at,pinned
    ) values (
      p_device_journal_id,caller,item.source_entry_id,item.target_entry_id,
      item.source_hash,item.source_updated_at,item.source_pinned_at,item.pinned
    ) on conflict(device_journal_id,source_entry_id) do nothing;
    select * into existing
    from deardaily_private.device_journal_migration_items i
    where i.device_journal_id=p_device_journal_id
      and i.source_entry_id=item.source_entry_id;
    if existing.user_id<>caller
       or existing.target_entry_id<>item.target_entry_id
       or existing.source_hash<>item.source_hash
       or existing.source_updated_at is distinct from item.source_updated_at
       or existing.source_pinned_at is distinct from item.source_pinned_at
       or existing.pinned<>item.pinned then
      raise exception 'Migration manifest changed after reservation' using errcode='23505';
    end if;
  end loop;
  if (select count(*) from deardaily_private.device_journal_migration_items i
      where i.device_journal_id=p_device_journal_id and i.user_id=caller)
     <> claim.expected_count then
    raise exception 'Migration manifest is incomplete' using errcode='22023';
  end if;
end;
$$;

create function public.verify_device_journal_migration_item(
  p_device_journal_id uuid,
  p_source_entry_id uuid
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  item deardaily_private.device_journal_migration_items%rowtype;
  target_exists boolean;
  target_pinned boolean;
begin
  if caller is null then raise exception 'Sign in required' using errcode='42501'; end if;
  perform deardaily_private.require_device_journal_mfa();
  select * into item
  from deardaily_private.device_journal_migration_items i
  where i.device_journal_id=p_device_journal_id
    and i.source_entry_id=p_source_entry_id and i.user_id=caller for update;
  if not found then raise exception 'Migration item unavailable' using errcode='42501'; end if;
  select exists(select 1 from public.journal_entries e
    where e.id=item.target_entry_id and e.user_id=caller and e.status='saved')
    into target_exists;
  select exists(select 1 from public.private_journal_pins p
    where p.entry_id=item.target_entry_id and p.user_id=caller)
    into target_pinned;
  if not target_exists or target_pinned is distinct from item.pinned then
    raise exception 'Copied entry or pin not verified' using errcode='55000';
  end if;
  update deardaily_private.device_journal_migration_items
  set verified=true
  where device_journal_id=p_device_journal_id and source_entry_id=p_source_entry_id
    and user_id=caller and not verified;
end;
$$;

create function public.finish_device_journal_migration(p_device_journal_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  claim deardaily_private.device_journal_migration_claims%rowtype;
  confirmed boolean;
begin
  if caller is null then raise exception 'Sign in required' using errcode='42501'; end if;
  perform deardaily_private.require_device_journal_mfa();
  select u.email_confirmed_at is not null into confirmed from auth.users u where u.id=caller;
  if not coalesce(confirmed,false) then
    raise exception 'Verified email required' using errcode='42501';
  end if;
  select * into claim from deardaily_private.device_journal_migration_claims c
  where c.device_journal_id=p_device_journal_id and c.user_id=caller for update;
  if not found then raise exception 'Migration unavailable' using errcode='42501'; end if;
  if claim.state='complete' then
    return pg_catalog.jsonb_build_object('state','complete','copied',claim.expected_count);
  end if;
  if (select count(*) from deardaily_private.device_journal_migration_items i
      where i.device_journal_id=p_device_journal_id and i.user_id=caller and i.verified)
      <> claim.expected_count
     or (select count(*) from deardaily_private.device_journal_migration_items i
      where i.device_journal_id=p_device_journal_id and i.user_id=caller)
      <> claim.expected_count then
    raise exception 'Not every local entry was verified' using errcode='55000';
  end if;
  update deardaily_private.device_journal_migration_claims
  set state='complete', completed_at=clock_timestamp()
  where device_journal_id=p_device_journal_id and user_id=caller;
  return pg_catalog.jsonb_build_object('state','complete','copied',claim.expected_count);
end;
$$;

create function deardaily_private.clear_migrated_order_after_edit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.version is distinct from new.version then
    update deardaily_private.device_journal_migration_items
    set source_updated_at=null
    where target_entry_id=old.id and user_id=old.user_id and verified;
  end if;
  return new;
end;
$$;
revoke all on function deardaily_private.clear_migrated_order_after_edit() from public,anon,authenticated;
create trigger clear_migrated_order_after_edit
after update on public.journal_entries
for each row execute function deardaily_private.clear_migrated_order_after_edit();

-- Browser-local private tags were not capped. Keep every supported private tag
-- when copying a guest record; publication continues to use its separate five-tag snapshot.
alter table public.journal_entries drop constraint journal_entries_tags_check;
alter table public.journal_entries add constraint journal_entries_tags_check
  check (cardinality(tags) <= 100 and array_position(tags,null) is null
    and char_length(array_to_string(tags,',')) <= 3099);

-- Private guest journals can pin more than six pages. Public profile pins retain
-- their existing six-item limit; the private pin endpoint gets a separate bound.
create or replace function public.set_journal_pin(target uuid, pinned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare caller uuid := auth.uid();
begin
  if caller is null or pinned is null then
    raise exception 'Sign in required' using errcode='42501';
  end if;
  perform deardaily_private.require_device_journal_mfa();
  perform pg_catalog.pg_advisory_xact_lock(1752621,pg_catalog.hashtext(caller::text));
  perform 1 from public.journal_entries where id=target and user_id=caller for key share;
  if not found then raise exception 'Entry unavailable' using errcode='42501'; end if;
  if not pinned then
    delete from public.private_journal_pins where entry_id=target and user_id=caller;
  elsif not exists(select 1 from public.private_journal_pins where entry_id=target) then
    if (select count(*) from public.private_journal_pins where user_id=caller)>=1000 then
      raise exception 'At most 1000 private pins' using errcode='54000';
    end if;
    insert into public.private_journal_pins(entry_id,user_id) values(target,caller);
  end if;
end;
$$;

-- Once the migration is complete, later pin/unpin actions become normal cloud
-- edits and stop using the original guest pin timestamp for ordering.
create function deardaily_private.clear_migrated_pin_order()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare changed_entry uuid; changed_user uuid;
begin
  if tg_op='DELETE' then
    changed_entry := old.entry_id;
    changed_user := old.user_id;
  else
    changed_entry := new.entry_id;
    changed_user := new.user_id;
  end if;
  update deardaily_private.device_journal_migration_items i
    set source_pinned_at=null
    where i.target_entry_id=changed_entry and i.user_id=changed_user and i.verified
      and exists(select 1 from deardaily_private.device_journal_migration_claims c
        where c.device_journal_id=i.device_journal_id and c.user_id=i.user_id and c.state='complete');
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function deardaily_private.clear_migrated_pin_order() from public,anon,authenticated;
create trigger clear_migrated_pin_order
  after insert or delete on public.private_journal_pins
  for each row execute function deardaily_private.clear_migrated_pin_order();

-- This replacement preserves the existing privacy filters and cursor contract,
-- adding original local update order as the tie-breaker for copied entries.
create function public.private_journal_page_after_v2(
  search_text text, mood_filter text, date_filter date, ordering text,
  after_id uuid, after_title text, after_date date, after_pin timestamptz,
  after_updated_at timestamptz
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with page as (
    select e.id,e.title,left(e.body,150) as body,e.mood,e.status,e.entry_date,
      e.page_icon,e.cover_preset,e.writing_document->'page' as cover,
      e.writing_document->>'icon' as icon,
      case when p.entry_id is null then null else coalesce(i.source_pinned_at,p.pinned_at) end as pinned_at,
      coalesce(i.source_updated_at,e.updated_at) as sort_updated_at
    from public.journal_entries e
    left join public.private_journal_pins p on p.entry_id=e.id and p.user_id=e.user_id
    left join deardaily_private.device_journal_migration_items i
      on i.target_entry_id=e.id and i.user_id=e.user_id and i.verified
    where e.user_id=(select auth.uid())
      and (mood_filter is null or e.mood=mood_filter)
      and (date_filter is null or e.entry_date=date_filter)
      and (coalesce(search_text,'')='' or strpos(lower(concat_ws(' ',e.title,e.body,array_to_string(e.tags,' '))),lower(left(search_text,200)))>0)
      and (
        after_id is null
        or (after_pin is not null and (p.entry_id is null or coalesce(i.source_pinned_at,p.pinned_at)<after_pin))
        or (
          (case when p.entry_id is null then null else coalesce(i.source_pinned_at,p.pinned_at) end) is not distinct from after_pin and
          case
            when ordering like 'random:%' then
              md5(ordering||e.id::text)<md5(ordering||after_id::text)
              or (md5(ordering||e.id::text)=md5(ordering||after_id::text) and e.id>after_id)
            when ordering='title' then
              e.title>after_title or (e.title=after_title and
                (coalesce(i.source_updated_at,e.updated_at)<after_updated_at or
                 (coalesce(i.source_updated_at,e.updated_at)=after_updated_at and e.id>after_id)))
            when ordering='oldest' then
              e.entry_date>after_date or (e.entry_date=after_date and
                (coalesce(i.source_updated_at,e.updated_at)<after_updated_at or
                 (coalesce(i.source_updated_at,e.updated_at)=after_updated_at and e.id>after_id)))
            else
              e.entry_date<after_date or (e.entry_date=after_date and
                (coalesce(i.source_updated_at,e.updated_at)<after_updated_at or
                 (coalesce(i.source_updated_at,e.updated_at)=after_updated_at and e.id<after_id)))
          end
        )
      )
    order by case when p.entry_id is null then null else coalesce(i.source_pinned_at,p.pinned_at) end desc nulls last,
      case when ordering like 'random:%' then md5(ordering||e.id::text) end desc,
      case when ordering='title' then e.title end asc,
      case when ordering='oldest' then e.entry_date end asc,
      case when ordering is distinct from 'oldest' and ordering is distinct from 'title' and coalesce(ordering,'') not like 'random:%' then e.entry_date end desc,
      case when ordering='title' or ordering='oldest' or (ordering is distinct from 'oldest' and ordering is distinct from 'title' and coalesce(ordering,'') not like 'random:%') then coalesce(i.source_updated_at,e.updated_at) end desc,
      case when ordering in ('oldest','title') or coalesce(ordering,'') like 'random:%' then e.id end asc,
      e.id desc
    limit 25
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(page) order by
    pinned_at desc nulls last,
    case when ordering like 'random:%' then md5(ordering||id::text) end desc,
    case when ordering='title' then title end asc,
    case when ordering='oldest' then entry_date end asc,
    case when ordering is distinct from 'oldest' and ordering is distinct from 'title' and coalesce(ordering,'') not like 'random:%' then entry_date end desc,
    case when ordering='title' or ordering='oldest' or (ordering is distinct from 'oldest' and ordering is distinct from 'title' and coalesce(ordering,'') not like 'random:%') then sort_updated_at end desc,
    case when ordering in ('oldest','title') or coalesce(ordering,'') like 'random:%' then id end asc,
    id desc
  ),'[]'::jsonb) from page;
$$;

revoke all on function public.set_journal_pin(uuid,boolean),
  public.claim_device_journal_migration(uuid,integer),
  public.device_journal_migration_status(uuid),
  public.reserve_device_journal_migration_items(uuid,jsonb),
  public.verify_device_journal_migration_item(uuid,uuid),
  public.finish_device_journal_migration(uuid),
  public.private_journal_page_after_v2(text,text,date,text,uuid,text,date,timestamptz,timestamptz)
  from public,anon,authenticated;
grant execute on function public.set_journal_pin(uuid,boolean),
  public.claim_device_journal_migration(uuid,integer),
  public.device_journal_migration_status(uuid),
  public.reserve_device_journal_migration_items(uuid,jsonb),
  public.verify_device_journal_migration_item(uuid,uuid),
  public.finish_device_journal_migration(uuid),
  public.private_journal_page_after_v2(text,text,date,text,uuid,text,date,timestamptz,timestamptz)
  to authenticated;
