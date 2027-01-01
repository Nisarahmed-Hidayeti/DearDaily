-- Private follows, likes, activity, and the reader's own following list.
-- Idempotent because the live Supabase project received the initial social
-- schema before it was added to the repository migration history.

create table if not exists deardaily_private.writer_follows (
  reader_id uuid not null references auth.users(id) on delete cascade,
  writer_id uuid not null references public.public_profiles(user_id) on delete cascade,
  primary key (reader_id, writer_id),
  check (reader_id <> writer_id)
);
create index if not exists writer_follows_writer
  on deardaily_private.writer_follows(writer_id);

create table if not exists deardaily_private.story_likes (
  story_id uuid not null references public.public_stories(id) on delete cascade,
  reader_id uuid not null references auth.users(id) on delete cascade,
  primary key (story_id, reader_id)
);
create index if not exists story_likes_reader
  on deardaily_private.story_likes(reader_id);

create table if not exists deardaily_private.social_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('follow', 'like')),
  story_id uuid references public.public_stories(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (recipient_id <> actor_id),
  check ((kind = 'follow' and story_id is null) or
         (kind = 'like' and story_id is not null))
);
create index if not exists social_notifications_recipient
  on deardaily_private.social_notifications(recipient_id, created_at desc, id desc);
create unique index if not exists social_notifications_follow_once
  on deardaily_private.social_notifications(recipient_id, actor_id)
  where kind = 'follow';
create unique index if not exists social_notifications_like_once
  on deardaily_private.social_notifications(recipient_id, actor_id, story_id)
  where kind = 'like';

alter table deardaily_private.writer_follows enable row level security;
alter table deardaily_private.writer_follows force row level security;
alter table deardaily_private.story_likes enable row level security;
alter table deardaily_private.story_likes force row level security;
alter table deardaily_private.social_notifications enable row level security;
alter table deardaily_private.social_notifications force row level security;
revoke all on deardaily_private.writer_follows,
  deardaily_private.story_likes,
  deardaily_private.social_notifications from public, anon, authenticated;

create or replace function deardaily_private.clear_writer_follows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from deardaily_private.writer_follows where writer_id = old.user_id;
  return new;
end;
$$;
revoke all on function deardaily_private.clear_writer_follows()
  from public, anon, authenticated;
drop trigger if exists clear_writer_follows on public.public_profiles;
create trigger clear_writer_follows
after update of username, visible on public.public_profiles
for each row when (old.username is distinct from new.username or not new.visible)
execute function deardaily_private.clear_writer_follows();

create or replace function deardaily_private.writer_follow(
  handle text, enabled boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := deardaily_private.require_permanent_account();
  writer uuid;
begin
  select p.user_id into writer from public.public_profiles p
  where p.username = handle and p.visible for share;
  if writer is null or writer = viewer then return null; end if;
  if enabled is false then
    delete from deardaily_private.writer_follows
    where reader_id = viewer and writer_id = writer;
    return false;
  end if;
  if exists (
    select 1 from deardaily_private.comment_blocks b
    where (b.blocker_id = writer and b.blocked_id = viewer)
       or (b.blocker_id = viewer and b.blocked_id = writer)
  ) then return null; end if;
  if enabled then
    insert into deardaily_private.writer_follows(reader_id, writer_id)
    values (viewer, writer) on conflict do nothing;
  end if;
  return exists (
    select 1 from deardaily_private.writer_follows
    where reader_id = viewer and writer_id = writer
  );
end;
$$;

create or replace function deardaily_private.story_like(
  story uuid, enabled boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := deardaily_private.require_permanent_account();
  writer uuid;
begin
  select s.user_id into writer from public.public_stories s
  where s.id = story for key share;
  if not found then return null; end if;
  if writer = viewer then
    return jsonb_build_object('count', (
      select count(*) from deardaily_private.story_likes l
      where l.story_id = story and not exists (
        select 1 from deardaily_private.comment_blocks b
        where (b.blocker_id = writer and b.blocked_id = l.reader_id)
           or (b.blocker_id = l.reader_id and b.blocked_id = writer)
      )
    ));
  end if;
  if exists (
    select 1 from deardaily_private.comment_blocks b
    where (b.blocker_id = writer and b.blocked_id = viewer)
       or (b.blocker_id = viewer and b.blocked_id = writer)
  ) then return null; end if;
  if enabled then
    insert into deardaily_private.story_likes(story_id, reader_id)
    values (story, viewer) on conflict do nothing;
  elsif enabled is false then
    delete from deardaily_private.story_likes
    where story_id = story and reader_id = viewer;
  end if;
  return jsonb_build_object('liked', exists (
    select 1 from deardaily_private.story_likes
    where story_id = story and reader_id = viewer
  ));
end;
$$;

create or replace function deardaily_private.followed_handles()
returns setof text language plpgsql stable security definer set search_path = '' as $$
declare viewer uuid := deardaily_private.require_permanent_account();
begin
  return query
    select p.username from deardaily_private.writer_follows f
    join public.public_profiles p on p.user_id = f.writer_id and p.visible
    where f.reader_id = viewer and not exists (
      select 1 from deardaily_private.comment_blocks b
      where (b.blocker_id = f.writer_id and b.blocked_id = viewer)
         or (b.blocker_id = viewer and b.blocked_id = f.writer_id)
    );
end;
$$;

create or replace function public.dd_writer_follow(
  handle text, enabled boolean default null
)
returns boolean language sql security invoker set search_path = '' as $$
  select deardaily_private.writer_follow(handle, enabled);
$$;
create or replace function public.dd_story_like(
  story uuid, enabled boolean default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select deardaily_private.story_like(story, enabled);
$$;
revoke all on function deardaily_private.writer_follow(text, boolean),
  deardaily_private.story_like(uuid, boolean),
  deardaily_private.followed_handles(),
  public.dd_writer_follow(text, boolean), public.dd_story_like(uuid, boolean)
  from public, anon, authenticated;
grant execute on function deardaily_private.writer_follow(text, boolean),
  deardaily_private.story_like(uuid, boolean),
  deardaily_private.followed_handles(),
  public.dd_writer_follow(text, boolean), public.dd_story_like(uuid, boolean)
  to authenticated;

create or replace view public.following_stories with (security_invoker = true) as
  select s.id, s.title, s.body, s.published_at, s.public_username,
         s.public_category, s.public_tags, s.public_mood,
         s.writing_document, s.page_icon, s.cover_preset, s.music, s.voice_notes
  from public.public_stories s
  where s.public_username is not null
    and s.public_username in (select deardaily_private.followed_handles());
revoke all on public.following_stories from public, anon, authenticated;
grant select on public.following_stories to authenticated;

create or replace function deardaily_private.notify_writer_followed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from deardaily_private.comment_blocks b
    where (b.blocker_id = new.writer_id and b.blocked_id = new.reader_id)
       or (b.blocker_id = new.reader_id and b.blocked_id = new.writer_id)
  ) then return new; end if;
  insert into deardaily_private.social_notifications as existing
    (recipient_id, actor_id, kind)
  select p.user_id, new.reader_id, 'follow'
  from public.public_profiles p
  where p.user_id = new.writer_id and p.visible
  on conflict (recipient_id, actor_id) where kind = 'follow'
  do update set created_at = excluded.created_at, read_at = null
    where existing.created_at <= pg_catalog.clock_timestamp() - interval '5 minutes';
  return new;
end;
$$;
revoke all on function deardaily_private.notify_writer_followed()
  from public, anon, authenticated;
drop trigger if exists notify_writer_followed on deardaily_private.writer_follows;
create trigger notify_writer_followed
after insert on deardaily_private.writer_follows
for each row execute function deardaily_private.notify_writer_followed();

create or replace function deardaily_private.notify_story_liked()
returns trigger language plpgsql security definer set search_path = '' as $$
declare writer uuid;
begin
  select s.user_id into writer from public.public_stories s where s.id = new.story_id;
  if writer is null or writer = new.reader_id then return new; end if;
  if exists (
    select 1 from deardaily_private.comment_blocks b
    where (b.blocker_id = writer and b.blocked_id = new.reader_id)
       or (b.blocker_id = new.reader_id and b.blocked_id = writer)
  ) then return new; end if;
  insert into deardaily_private.social_notifications as existing
    (recipient_id, actor_id, kind, story_id)
  values (writer, new.reader_id, 'like', new.story_id)
  on conflict (recipient_id, actor_id, story_id) where kind = 'like'
  do update set created_at = excluded.created_at, read_at = null
    where existing.created_at <= pg_catalog.clock_timestamp() - interval '5 minutes';
  return new;
end;
$$;
revoke all on function deardaily_private.notify_story_liked()
  from public, anon, authenticated;
drop trigger if exists notify_story_liked on deardaily_private.story_likes;
create trigger notify_story_liked
after insert on deardaily_private.story_likes
for each row execute function deardaily_private.notify_story_liked();

create or replace function deardaily_private.dd_my_social_notification_page(
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare viewer uuid; items jsonb; more boolean; next_at timestamptz; next_id uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  viewer := deardaily_private.require_permanent_account();
  if p_limit is null or p_limit < 1 or p_limit > 50
     or ((p_before_created_at is null) <> (p_before_id is null)) then
    raise exception 'Invalid notification page' using errcode = '22023';
  end if;
  with eligible as (
    select n.id, n.kind, n.story_id, n.created_at, n.read_at,
      s.title as story_title,
      case when p.user_id is not null and p.visible then
        jsonb_build_object('kind','named','display_name',p.display_name,
          'username',p.username,'avatar',p.avatar)
        else jsonb_build_object('kind','anonymous','label','A reader') end as author
    from deardaily_private.social_notifications n
    left join public.public_stories s
      on n.kind = 'like' and s.id = n.story_id and s.user_id = n.recipient_id
    left join public.public_profiles p on p.user_id = n.actor_id and p.visible
    where n.recipient_id = viewer
      and (n.kind = 'follow' or s.id is not null)
      and not exists (
        select 1 from deardaily_private.comment_blocks b
        where (b.blocker_id = viewer and b.blocked_id = n.actor_id)
           or (b.blocker_id = n.actor_id and b.blocked_id = viewer)
      )
      and (p_before_id is null or
           (n.created_at, n.id) < (p_before_created_at, p_before_id))
  ), page as (
    select * from eligible order by created_at desc, id desc limit p_limit + 1
  ), limited as (
    select * from page order by created_at desc, id desc limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'kind', kind, 'story_id', story_id, 'story_title', story_title,
    'comment_id', null, 'parent_id', null, 'body', null, 'author', author,
    'created_at', created_at, 'notification_created_at', created_at,
    'read_at', read_at
  ) order by created_at desc, id desc), '[]'::jsonb),
    (select count(*) > p_limit from page),
    (select created_at from limited order by created_at asc, id asc limit 1),
    (select id from limited order by created_at asc, id asc limit 1)
  into items, more, next_at, next_id
  from limited;
  return jsonb_build_object('items', items, 'has_more', coalesce(more,false),
    'next_cursor', case when coalesce(more,false) and next_id is not null
      then jsonb_build_object('created_at',next_at,'id',next_id) else null end);
end;
$$;

create or replace function deardaily_private.dd_activity_unread_count()
returns integer language plpgsql security definer set search_path = '' as $$
declare viewer uuid; total bigint;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  viewer := deardaily_private.require_permanent_account();
  select public.dd_comment_notifications_unread_count()::bigint
    + (select count(*)
       from deardaily_private.social_notifications n
       left join public.public_stories s
         on n.kind = 'like' and s.id = n.story_id and s.user_id = n.recipient_id
       where n.recipient_id = viewer and n.read_at is null
         and (n.kind = 'follow' or s.id is not null)
         and not exists (select 1 from deardaily_private.comment_blocks b where
           (b.blocker_id = viewer and b.blocked_id = n.actor_id) or
           (b.blocker_id = n.actor_id and b.blocked_id = viewer)))
    into total;
  return least(total, 2147483647)::integer;
end;
$$;

create or replace function deardaily_private.dd_mark_social_notification_read(
  p_notification_id uuid
)
returns void language plpgsql security definer set search_path = '' as $$
declare viewer uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  viewer := deardaily_private.require_permanent_account();
  update deardaily_private.social_notifications n
    set read_at = coalesce(n.read_at, now())
    where n.id = p_notification_id and n.recipient_id = viewer;
end;
$$;

create or replace function deardaily_private.dd_my_following_page(
  p_after_display_name text default null,
  p_after_username text default null,
  p_limit integer default 20
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare viewer uuid; items jsonb; more boolean; next_name text; next_username text;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  viewer := deardaily_private.require_permanent_account();
  if p_limit is null or p_limit < 1 or p_limit > 50
     or ((p_after_display_name is null) <> (p_after_username is null))
     or length(coalesce(p_after_display_name,'')) > 80
     or length(coalesce(p_after_username,'')) > 24 then
    raise exception 'Invalid following page' using errcode = '22023';
  end if;
  with eligible as (
    select p.username, p.display_name, p.avatar,
           lower(p.display_name) collate "C" as sort_name,
           lower(p.username) collate "C" as sort_username
    from deardaily_private.writer_follows f
    join public.public_profiles p on p.user_id = f.writer_id and p.visible
    where f.reader_id = viewer
      and not exists (
        select 1 from deardaily_private.comment_blocks b
        where (b.blocker_id = viewer and b.blocked_id = f.writer_id)
           or (b.blocker_id = f.writer_id and b.blocked_id = viewer)
      )
      and (p_after_username is null or
        (lower(p.display_name) collate "C", lower(p.username) collate "C") >
        (lower(p_after_display_name) collate "C", lower(p_after_username) collate "C"))
  ), page as (
    select * from eligible order by sort_name, sort_username limit p_limit + 1
  ), limited as (
    select * from page order by sort_name, sort_username limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'username', username, 'display_name', display_name, 'avatar', avatar
  ) order by sort_name, sort_username), '[]'::jsonb),
    (select count(*) > p_limit from page),
    (select display_name from limited order by sort_name desc, sort_username desc limit 1),
    (select username from limited order by sort_name desc, sort_username desc limit 1)
  into items, more, next_name, next_username
  from limited;
  return jsonb_build_object('items', items, 'has_more', coalesce(more,false),
    'next_cursor', case when coalesce(more,false) and next_username is not null
      then jsonb_build_object('display_name',next_name,'username',next_username)
      else null end);
end;
$$;

create or replace function public.dd_my_social_notification_page(
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20
)
returns jsonb language sql security invoker set search_path = '' as $$
  select deardaily_private.dd_my_social_notification_page(
    p_before_created_at, p_before_id, p_limit
  );
$$;
create or replace function public.dd_activity_unread_count()
returns integer language sql security invoker set search_path = '' as $$
  select deardaily_private.dd_activity_unread_count();
$$;
create or replace function public.dd_mark_social_notification_read(
  p_notification_id uuid
)
returns void language sql security invoker set search_path = '' as $$
  select deardaily_private.dd_mark_social_notification_read(p_notification_id);
$$;
create or replace function public.dd_my_following_page(
  p_after_display_name text default null,
  p_after_username text default null,
  p_limit integer default 20
)
returns jsonb language sql security invoker set search_path = '' as $$
  select deardaily_private.dd_my_following_page(
    p_after_display_name, p_after_username, p_limit
  );
$$;

revoke all on function deardaily_private.dd_my_social_notification_page(timestamptz, uuid, integer),
  deardaily_private.dd_activity_unread_count(),
  deardaily_private.dd_mark_social_notification_read(uuid),
  deardaily_private.dd_my_following_page(text, text, integer),
  public.dd_my_social_notification_page(timestamptz, uuid, integer),
  public.dd_activity_unread_count(),
  public.dd_mark_social_notification_read(uuid),
  public.dd_my_following_page(text, text, integer)
  from public, anon, authenticated;
grant execute on function deardaily_private.dd_my_social_notification_page(timestamptz, uuid, integer),
  deardaily_private.dd_activity_unread_count(),
  deardaily_private.dd_mark_social_notification_read(uuid),
  deardaily_private.dd_my_following_page(text, text, integer),
  public.dd_my_social_notification_page(timestamptz, uuid, integer),
  public.dd_activity_unread_count(),
  public.dd_mark_social_notification_read(uuid),
  public.dd_my_following_page(text, text, integer)
  to authenticated;
