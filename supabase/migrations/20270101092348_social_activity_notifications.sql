-- Store follow and like activity privately, and expose only recipient-scoped RPCs.
create table deardaily_private.social_notifications (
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
create index social_notifications_recipient
  on deardaily_private.social_notifications(recipient_id, created_at desc, id desc);
create unique index social_notifications_follow_once
  on deardaily_private.social_notifications(recipient_id, actor_id)
  where kind = 'follow';
create unique index social_notifications_like_once
  on deardaily_private.social_notifications(recipient_id, actor_id, story_id)
  where kind = 'like';

alter table deardaily_private.social_notifications enable row level security;
alter table deardaily_private.social_notifications force row level security;
revoke all on deardaily_private.social_notifications from public, anon, authenticated;

create function deardaily_private.notify_writer_followed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from deardaily_private.comment_blocks b
    where (b.blocker_id = new.writer_id and b.blocked_id = new.reader_id)
       or (b.blocker_id = new.reader_id and b.blocked_id = new.writer_id)
  ) then return new; end if;
  insert into deardaily_private.social_notifications(recipient_id, actor_id, kind)
  select p.user_id, new.reader_id, 'follow'
  from public.public_profiles p
  where p.user_id = new.writer_id and p.visible
  on conflict (recipient_id, actor_id) where kind = 'follow' do nothing;
  return new;
end;
$$;
revoke all on function deardaily_private.notify_writer_followed() from public, anon, authenticated;
create trigger notify_writer_followed
after insert on deardaily_private.writer_follows
for each row execute function deardaily_private.notify_writer_followed();

create function deardaily_private.notify_story_liked()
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
  insert into deardaily_private.social_notifications(recipient_id, actor_id, kind, story_id)
  values (writer, new.reader_id, 'like', new.story_id)
  on conflict (recipient_id, actor_id, story_id) where kind = 'like' do nothing;
  return new;
end;
$$;
revoke all on function deardaily_private.notify_story_liked() from public, anon, authenticated;
create trigger notify_story_liked
after insert on deardaily_private.story_likes
for each row execute function deardaily_private.notify_story_liked();

-- These functions reveal only the signed-in recipient's activity. Attribution is
-- resolved at read time so a hidden or renamed profile becomes "A reader".
create function public.dd_my_social_notification_page(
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
      and (p_before_id is null or (n.created_at, n.id) < (p_before_created_at, p_before_id))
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

create function public.dd_activity_unread_count()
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

create function public.dd_mark_social_notification_read(p_notification_id uuid)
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

revoke all on function public.dd_my_social_notification_page(timestamptz,uuid,integer)
  from public, anon, authenticated;
revoke all on function public.dd_activity_unread_count()
  from public, anon, authenticated;
revoke all on function public.dd_mark_social_notification_read(uuid)
  from public, anon, authenticated;
grant execute on function public.dd_my_social_notification_page(timestamptz,uuid,integer)
  to authenticated;
grant execute on function public.dd_activity_unread_count()
  to authenticated;
grant execute on function public.dd_mark_social_notification_read(uuid)
  to authenticated;
