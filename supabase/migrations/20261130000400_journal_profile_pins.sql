-- Private pins use their own rows so pinning never changes editor versions.
create table public.private_journal_pins (
  entry_id uuid primary key references public.journal_entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  pinned_at timestamptz not null default clock_timestamp()
);
create index private_journal_pins_owner on public.private_journal_pins(user_id);
alter table public.private_journal_pins enable row level security;
revoke all on public.private_journal_pins from public, anon, authenticated;
grant select on public.private_journal_pins to authenticated;
create policy read_own_journal_pins on public.private_journal_pins for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.public_stories add column pinned_at timestamptz;
grant select(pinned_at) on public.public_stories to anon, authenticated;
create index profile_story_pins on public.public_stories
  (public_username, pinned_at desc nulls last, published_at desc, id desc);

create function deardaily_private.clear_stale_story_pin()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.public_username is distinct from new.public_username then
    new.pinned_at := null;
  end if;
  return new;
end;
$$;
create trigger clear_stale_story_pin before update of public_username on public.public_stories
for each row execute function deardaily_private.clear_stale_story_pin();

create function public.set_journal_pin(target uuid, pinned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare caller uuid := auth.uid();
begin
  if caller is null or pinned is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(1752621, hashtext(caller::text));
  perform 1 from public.journal_entries where id = target and user_id = caller for key share;
  if not found then raise exception 'Entry unavailable' using errcode = '42501'; end if;
  if not pinned then
    delete from public.private_journal_pins where entry_id = target and user_id = caller;
  elsif not exists(select 1 from public.private_journal_pins where entry_id = target) then
    if (select count(*) from public.private_journal_pins where user_id = caller) >= 6 then
      raise exception 'At most six private pins' using errcode = '54000';
    end if;
    insert into public.private_journal_pins(entry_id,user_id) values(target,caller);
  end if;
end;
$$;

create function public.set_profile_story_pin(target uuid, pinned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  story record;
begin
  if caller is null or pinned is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(1752622, hashtext(caller::text));
  -- Match profile detachment’s lock order before touching the published snapshot.
  perform 1 from public.public_profiles where user_id = caller for share;
  select s.pinned_at, s.public_username into story from public.public_stories s
    where s.id = target and s.user_id = caller for update;
  if not found then raise exception 'Story unavailable' using errcode = '42501'; end if;
  if not pinned then
    update public.public_stories set pinned_at = null where id = target and pinned_at is not null;
  elsif story.pinned_at is null then
    if story.public_username is null then raise exception 'Story must show on your profile' using errcode = '23514'; end if;
    if (select count(*) from public.public_stories where user_id = caller and pinned_at is not null) >= 6 then
      raise exception 'At most six profile pins' using errcode = '54000';
    end if;
    update public.public_stories set pinned_at = clock_timestamp() where id = target;
  end if;
end;
$$;
revoke all on function public.set_journal_pin(uuid,boolean), public.set_profile_story_pin(uuid,boolean) from public, anon;
grant execute on function public.set_journal_pin(uuid,boolean), public.set_profile_story_pin(uuid,boolean) to authenticated;

create or replace function public.private_journal_page(
  search_text text, mood_filter text, date_filter date, ordering text, page_number integer
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with page as (
    select e.id, title, left(body, 150) as body, mood, status, entry_date,
      page_icon, cover_preset, writing_document->'page' as cover,
      writing_document->>'icon' as icon, p.pinned_at
    from public.journal_entries e
    left join public.private_journal_pins p on p.entry_id = e.id
    where e.user_id = (select auth.uid())
      and (mood_filter is null or mood = mood_filter)
      and (date_filter is null or entry_date = date_filter)
      and (coalesce(search_text, '') = '' or strpos(
        lower(concat_ws(' ', title, body, array_to_string(tags, ' '))),
        lower(left(search_text, 200))
      ) > 0)
    order by
      p.pinned_at desc nulls last,
      case when ordering = 'title' then title end asc,
      case when ordering = 'oldest' then entry_date end asc,
      case when ordering is distinct from 'oldest' and ordering is distinct from 'title' then entry_date end desc,
      case when ordering in ('oldest', 'title') then e.id end asc,
      e.id desc
    limit 25 offset (greatest(0, least(coalesce(page_number, 0), 10000))::bigint * 24)
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by
    pinned_at desc nulls last,
    case when ordering = 'title' then title end asc,
    case when ordering = 'oldest' then entry_date end asc,
    case when ordering is distinct from 'oldest' and ordering is distinct from 'title' then entry_date end desc,
    case when ordering in ('oldest', 'title') then id end asc,
    id desc
  ), '[]'::jsonb) from page;
$$;
