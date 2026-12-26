-- A browser journal remains a separate local account. This migration only
-- records and executes an explicitly approved first-account private copy.

create table deardaily_private.guest_journal_signup_intents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source_id uuid not null,
  decision text not null check (decision in ('copy', 'keep-local')),
  created_at timestamptz not null default clock_timestamp()
);

create table deardaily_private.guest_journal_claims (
  source_id uuid primary key,
  user_id uuid references auth.users(id) on delete set null,
  decision text not null check (decision in ('copy', 'keep-local')),
  claimed_at timestamptz not null default clock_timestamp()
);

create table deardaily_private.guest_journal_copies (
  source_id uuid primary key references deardaily_private.guest_journal_claims(source_id),
  user_id uuid references auth.users(id) on delete set null,
  expected_count integer not null check (expected_count between 1 and 10000),
  state text not null default 'copying'
    check (state in ('copying', 'complete', 'attention')),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz
);

create table deardaily_private.guest_journal_copy_items (
  source_id uuid not null references deardaily_private.guest_journal_copies(source_id) on delete cascade,
  source_entry_id text not null check (char_length(source_entry_id) between 1 and 200),
  target_entry_id uuid not null unique,
  source_revision text not null check (source_revision ~ '^[0-9a-f]{64}$'),
  state text not null default 'pending'
    check (state in ('pending', 'written', 'verified', 'deleted')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (source_id, source_entry_id)
);

alter table deardaily_private.guest_journal_signup_intents enable row level security;
alter table deardaily_private.guest_journal_signup_intents force row level security;
alter table deardaily_private.guest_journal_claims enable row level security;
alter table deardaily_private.guest_journal_claims force row level security;
alter table deardaily_private.guest_journal_copies enable row level security;
alter table deardaily_private.guest_journal_copies force row level security;
alter table deardaily_private.guest_journal_copy_items enable row level security;
alter table deardaily_private.guest_journal_copy_items force row level security;
revoke all on deardaily_private.guest_journal_signup_intents,
  deardaily_private.guest_journal_claims,
  deardaily_private.guest_journal_copies,
  deardaily_private.guest_journal_copy_items from public, anon, authenticated;

-- raw_user_meta_data is treated only as a request captured at user creation.
-- Every later operation is authorized by auth.uid(), the immutable server row,
-- confirmed contact information, and the atomic one-source claim below.
create function deardaily_private.capture_guest_journal_signup_intent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  request jsonb := new.raw_user_meta_data -> 'deardaily_guest_journal';
  source uuid;
  decision_value text;
begin
  if new.is_anonymous is true or jsonb_typeof(request) is distinct from 'object' then
    return new;
  end if;
  begin
    source := (request ->> 'source_id')::uuid;
  exception when invalid_text_representation then
    return new;
  end;
  decision_value := request ->> 'decision';
  if source is null or decision_value is null
     or decision_value not in ('copy', 'keep-local') then
    return new;
  end if;
  insert into deardaily_private.guest_journal_signup_intents(user_id, source_id, decision)
    values (new.id, source, decision_value)
    on conflict (user_id) do nothing;
  if new.email_confirmed_at is not null or new.phone_confirmed_at is not null then
    insert into deardaily_private.guest_journal_claims(source_id, user_id, decision)
      values (source, new.id, decision_value) on conflict (source_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function deardaily_private.capture_guest_journal_signup_intent() from public, anon, authenticated;
create trigger deardaily_capture_guest_journal_signup
after insert on auth.users
for each row execute function deardaily_private.capture_guest_journal_signup_intent();

create function deardaily_private.claim_guest_journal_source_after_confirmation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  source uuid;
  decision_value text;
begin
  if new.is_anonymous is true or
     (new.email_confirmed_at is null and new.phone_confirmed_at is null) or
     (old.email_confirmed_at is not null or old.phone_confirmed_at is not null) then
    return new;
  end if;
  select i.source_id, i.decision into source, decision_value
    from deardaily_private.guest_journal_signup_intents i where i.user_id = new.id;
  if source is not null then
    insert into deardaily_private.guest_journal_claims(source_id, user_id, decision)
      values (source, new.id, decision_value) on conflict (source_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function deardaily_private.claim_guest_journal_source_after_confirmation() from public, anon, authenticated;
create trigger deardaily_claim_guest_journal_after_confirmation
after update of email_confirmed_at, phone_confirmed_at on auth.users
for each row execute function deardaily_private.claim_guest_journal_source_after_confirmation();

create function public.bind_guest_journal_signup(
  source_journal_id uuid,
  signup_decision text
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then return false; end if;
  perform deardaily_private.require_device_journal_mfa();
  if signup_decision is null or signup_decision not in ('copy', 'keep-local') then return false; end if;
  return exists (
    select 1 from auth.users u
    join deardaily_private.guest_journal_signup_intents i on i.user_id = u.id
    join deardaily_private.guest_journal_claims c on c.source_id = i.source_id
    where u.id = caller
      and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
      and u.is_anonymous is not true
      and i.source_id = source_journal_id
      and i.decision = signup_decision
      and c.user_id = caller
      and c.decision = signup_decision
  );
end;
$$;

create function public.finish_guest_journal_signup_without_copy(source_journal_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  intent deardaily_private.guest_journal_signup_intents%rowtype;
  claim deardaily_private.guest_journal_claims%rowtype;
begin
  if caller is null then return false; end if;
  perform deardaily_private.require_device_journal_mfa();
  perform 1 from auth.users u where u.id = caller
    and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
    and u.is_anonymous is not true for update;
  if not found then return false; end if;
  select * into intent from deardaily_private.guest_journal_signup_intents i
    where i.user_id = caller and i.source_id = source_journal_id and i.decision = 'keep-local'
    for update;
  if not found then return false; end if;
  insert into deardaily_private.guest_journal_claims(source_id, user_id, decision)
    values (source_journal_id, caller, 'keep-local') on conflict (source_id) do nothing;
  select * into claim from deardaily_private.guest_journal_claims c
    where c.source_id = source_journal_id for update;
  return coalesce(claim.user_id = caller and claim.decision = 'keep-local', false);
end;
$$;

create function public.begin_guest_journal_copy(
  source_journal_id uuid,
  entry_manifest jsonb
)
returns table(source_entry_id text, target_entry_id uuid, state text)
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  intent deardaily_private.guest_journal_signup_intents%rowtype;
  claim deardaily_private.guest_journal_claims%rowtype;
  copy_record deardaily_private.guest_journal_copies%rowtype;
  item jsonb;
  source_value text;
  revision_value text;
  item_count integer;
begin
  if caller is null then raise exception 'Guest copy unavailable' using errcode = '42501'; end if;
  perform deardaily_private.require_device_journal_mfa();
  if jsonb_typeof(entry_manifest) is distinct from 'array'
     or jsonb_array_length(entry_manifest) < 1
     or jsonb_array_length(entry_manifest) > 10000 then
    raise exception 'Guest copy unavailable' using errcode = '22023';
  end if;
  perform 1 from auth.users u where u.id = caller
    and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
    and u.is_anonymous is not true for update;
  if not found then raise exception 'Guest copy unavailable' using errcode = '42501'; end if;
  select * into intent from deardaily_private.guest_journal_signup_intents i
    where i.user_id = caller and i.source_id = source_journal_id and i.decision = 'copy'
    for update;
  if not found then raise exception 'Guest copy unavailable' using errcode = '42501'; end if;

  insert into deardaily_private.guest_journal_claims(source_id, user_id, decision)
    values (source_journal_id, caller, 'copy') on conflict (source_id) do nothing;
  select * into claim from deardaily_private.guest_journal_claims c
    where c.source_id = source_journal_id for update;
  if claim.user_id is distinct from caller or claim.decision is distinct from 'copy' then
    raise exception 'Guest copy unavailable' using errcode = '42501';
  end if;

  insert into deardaily_private.guest_journal_copies(source_id, user_id, expected_count)
    values (source_journal_id, caller, jsonb_array_length(entry_manifest))
    on conflict (source_id) do nothing;
  select * into copy_record from deardaily_private.guest_journal_copies c
    where c.source_id = source_journal_id for update;
  if copy_record.user_id is distinct from caller or copy_record.state = 'attention'
     or copy_record.expected_count <> jsonb_array_length(entry_manifest) then
    raise exception 'Guest copy unavailable' using errcode = '42501';
  end if;

  for item in select value from jsonb_array_elements(entry_manifest) loop
    if jsonb_typeof(item) is distinct from 'object'
       or (select count(*) from jsonb_object_keys(item)) <> 2 then
      raise exception 'Guest copy unavailable' using errcode = '22023';
    end if;
    source_value := item ->> 'source_entry_id';
    revision_value := item ->> 'revision';
    if source_value is null or char_length(source_value) not between 1 and 200
       or revision_value !~ '^[0-9a-f]{64}$' then
      raise exception 'Guest copy unavailable' using errcode = '22023';
    end if;
    insert into deardaily_private.guest_journal_copy_items(
      source_id, source_entry_id, target_entry_id, source_revision
    ) values (source_journal_id, source_value, gen_random_uuid(), revision_value)
      on conflict on constraint guest_journal_copy_items_pkey do nothing;
  end loop;

  select count(*) into item_count from deardaily_private.guest_journal_copy_items i
    where i.source_id = source_journal_id;
  if item_count <> copy_record.expected_count
     or exists (
       select 1 from jsonb_array_elements(entry_manifest) j(value)
       left join deardaily_private.guest_journal_copy_items i
         on i.source_id = source_journal_id and i.source_entry_id = (j.value ->> 'source_entry_id')
       where i.source_entry_id is null or i.source_revision <> (j.value ->> 'revision')
     ) then
    raise exception 'Guest copy unavailable' using errcode = '23514';
  end if;

  return query select i.source_entry_id, i.target_entry_id, i.state
    from deardaily_private.guest_journal_copy_items i
    where i.source_id = source_journal_id
    order by i.source_entry_id;
end;
$$;

create function public.copy_guest_journal_entry(
  source_journal_id uuid,
  source_entry_id text,
  entry_payload text
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  item deardaily_private.guest_journal_copy_items%rowtype;
  copy_record deardaily_private.guest_journal_copies%rowtype;
  payload jsonb;
  allowed text[] := array[
    'id','updated_at','created_at','title','body','entry_date','mood','category','tags',
    'status','voice_notes','music','writing_document','page_icon','cover_preset','pinnedAt'
  ];
  supplied_tags text[];
begin
  if caller is null then
    raise exception 'Guest copy unavailable' using errcode = '42501';
  end if;
  perform deardaily_private.require_device_journal_mfa();
  if entry_payload is null or octet_length(entry_payload) > 500000 then
    raise exception 'Guest copy unavailable' using errcode = '42501';
  end if;
  select * into copy_record from deardaily_private.guest_journal_copies c
    where c.source_id = source_journal_id and c.user_id = caller for update;
  if not found or copy_record.state <> 'copying' then
    raise exception 'Guest copy unavailable' using errcode = '42501';
  end if;
  select * into item from deardaily_private.guest_journal_copy_items i
    where i.source_id = source_journal_id and i.source_entry_id = copy_guest_journal_entry.source_entry_id
    for update;
  if not found then raise exception 'Guest copy unavailable' using errcode = '42501'; end if;
  if item.state = 'deleted' then return 'deleted'; end if;
  if item.state = 'verified' then return 'verified'; end if;
  if pg_catalog.encode(
       pg_catalog.sha256(pg_catalog.convert_to(entry_payload, 'UTF8')), 'hex'
     ) <> item.source_revision then
    raise exception 'Guest copy unavailable' using errcode = '23514';
  end if;
  begin
    payload := entry_payload::jsonb;
  exception when others then
    raise exception 'Guest copy unavailable' using errcode = '22023';
  end;
  if jsonb_typeof(payload) is distinct from 'object'
     or exists (
       select 1 from jsonb_object_keys(payload) as keys(key)
       where keys.key <> all(allowed)
     )
     or payload ->> 'id' is distinct from item.source_entry_id then
    raise exception 'Guest copy unavailable' using errcode = '22023';
  end if;
  if item.state = 'written' then return 'written'; end if;
  if coalesce(jsonb_array_length(
    coalesce(nullif(payload -> 'voice_notes', 'null'::jsonb), '[]'::jsonb)
  ), 0) > 0 then
    raise exception 'Voice transfer unavailable' using errcode = '0A000';
  end if;
  if jsonb_typeof(payload -> 'tags') is distinct from 'array' then
    raise exception 'Guest copy unavailable' using errcode = '22023';
  end if;
  select coalesce(array_agg(value order by ordinal), '{}'::text[]) into supplied_tags
    from jsonb_array_elements_text(payload -> 'tags') with ordinality as t(value, ordinal);

  insert into public.journal_entries(
    id, user_id, title, body, mood, tags, category, entry_date, status,
    writing_document, page_icon, cover_preset, music, voice_notes, created_at, updated_at
  ) values (
    item.target_entry_id,
    caller,
    payload ->> 'title',
    payload ->> 'body',
    payload ->> 'mood',
    supplied_tags,
    payload ->> 'category',
    (payload ->> 'entry_date')::date,
    payload ->> 'status',
    nullif(payload -> 'writing_document', 'null'::jsonb),
    payload ->> 'page_icon',
    payload ->> 'cover_preset',
    nullif(payload -> 'music', 'null'::jsonb),
    coalesce(nullif(payload -> 'voice_notes', 'null'::jsonb), '[]'::jsonb),
    coalesce((payload ->> 'created_at')::timestamptz, clock_timestamp()),
    (payload ->> 'updated_at')::timestamptz
  );
  if nullif(payload ->> 'pinnedAt', '') is not null then
    insert into public.private_journal_pins(entry_id, user_id, pinned_at)
      values(item.target_entry_id, caller, (payload ->> 'pinnedAt')::timestamptz);
  end if;
  update deardaily_private.guest_journal_copy_items i set state = 'written'
    where i.source_id = source_journal_id and i.source_entry_id = item.source_entry_id;
  return 'written';
end;
$$;

create function public.confirm_guest_journal_entry_copy(
  source_journal_id uuid,
  source_entry_id text
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  item deardaily_private.guest_journal_copy_items%rowtype;
begin
  if caller is null then return false; end if;
  perform deardaily_private.require_device_journal_mfa();
  select i.* into item from deardaily_private.guest_journal_copy_items i
    join deardaily_private.guest_journal_copies c on c.source_id = i.source_id
    where i.source_id = source_journal_id and i.source_entry_id = confirm_guest_journal_entry_copy.source_entry_id
      and c.user_id = caller and c.state = 'copying' for update of i;
  if not found or item.state = 'deleted' then return false; end if;
  if item.state = 'verified' then return true; end if;
  if item.state <> 'written' or not exists (
    select 1 from public.journal_entries e
    where e.id = item.target_entry_id and e.user_id = caller and e.version = 1
  ) then return false; end if;
  update deardaily_private.guest_journal_copy_items i set state = 'verified'
    where i.source_id = source_journal_id and i.source_entry_id = item.source_entry_id;
  return true;
end;
$$;

create function public.finish_guest_journal_copy(source_journal_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  copy_record deardaily_private.guest_journal_copies%rowtype;
begin
  if caller is null then return false; end if;
  perform deardaily_private.require_device_journal_mfa();
  select * into copy_record from deardaily_private.guest_journal_copies c
    where c.source_id = source_journal_id and c.user_id = caller for update;
  if not found then return false; end if;
  if copy_record.state = 'complete' then return true; end if;
  if copy_record.state <> 'copying' or
     (select count(*) from deardaily_private.guest_journal_copy_items i
       where i.source_id = source_journal_id and i.state = 'verified') <> copy_record.expected_count then
    return false;
  end if;
  update deardaily_private.guest_journal_copies c
    set state = 'complete', completed_at = clock_timestamp()
    where c.source_id = source_journal_id and c.user_id = caller;
  return true;
end;
$$;

create function deardaily_private.note_deleted_guest_copy_entry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update deardaily_private.guest_journal_copy_items i set state = 'deleted'
    where i.target_entry_id = old.id and i.state in ('pending', 'written', 'verified');
  return old;
end;
$$;
revoke all on function deardaily_private.note_deleted_guest_copy_entry() from public, anon, authenticated;
create trigger note_deleted_guest_copy_entry
after delete on public.journal_entries
for each row execute function deardaily_private.note_deleted_guest_copy_entry();

-- Keep only the source claim after account deletion. Entry IDs and revision
-- fingerprints are no longer needed once the private cloud account is removed.
create function deardaily_private.purge_guest_journal_copy_manifest_on_account_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from deardaily_private.guest_journal_copies c where c.user_id = old.id;
  return old;
end;
$$;
revoke all on function deardaily_private.purge_guest_journal_copy_manifest_on_account_delete()
  from public, anon, authenticated;
create trigger purge_guest_journal_copy_manifest_on_account_delete
before delete on auth.users
for each row execute function deardaily_private.purge_guest_journal_copy_manifest_on_account_delete();

revoke all on function public.finish_guest_journal_signup_without_copy(uuid) from public, anon;
revoke all on function public.bind_guest_journal_signup(uuid,text) from public, anon;
revoke all on function public.begin_guest_journal_copy(uuid,jsonb) from public, anon;
revoke all on function public.copy_guest_journal_entry(uuid,text,text) from public, anon;
revoke all on function public.confirm_guest_journal_entry_copy(uuid,text) from public, anon;
revoke all on function public.finish_guest_journal_copy(uuid) from public, anon;
grant execute on function public.finish_guest_journal_signup_without_copy(uuid) to authenticated;
grant execute on function public.bind_guest_journal_signup(uuid,text) to authenticated;
grant execute on function public.begin_guest_journal_copy(uuid,jsonb) to authenticated;
grant execute on function public.copy_guest_journal_entry(uuid,text,text) to authenticated;
grant execute on function public.confirm_guest_journal_entry_copy(uuid,text) to authenticated;
grant execute on function public.finish_guest_journal_copy(uuid) to authenticated;

comment on table deardaily_private.guest_journal_signup_intents is
  'Immutable server-captured signup request; not used without a verified caller and atomic source claim.';
comment on table deardaily_private.guest_journal_claims is
  'One confirmed-account decision per browser-local journal source; retained after account deletion to prevent reassignment.';
comment on table deardaily_private.guest_journal_copy_items is
  'Private content-free idempotency manifest mapping local IDs to independent cloud entry IDs.';
