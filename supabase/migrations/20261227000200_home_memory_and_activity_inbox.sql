-- Home reads a small private metadata projection and writers receive comment
-- activity in one always-on inbox. Journal bodies remain outside this API.

create or replace function public.dd_home_memory_candidates(
  p_today date,
  p_seed text,
  p_limit integer default 80
)
returns table (
  id uuid,
  title text,
  entry_date date,
  updated_at timestamptz,
  cover jsonb,
  icon text,
  cover_preset text
)
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if p_today is null or p_seed is null or pg_catalog.char_length(p_seed) > 100
     or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid Home memory request' using errcode = '22023';
  end if;
  return query
    select e.id, e.title, e.entry_date, e.updated_at,
      e.writing_document->'page', e.writing_document->>'icon', e.cover_preset
    from public.journal_entries e
    where e.user_id = auth.uid()
      and e.status = 'saved'
      and e.entry_date < p_today
      and (
        (extract(month from e.entry_date), extract(day from e.entry_date)) =
        (extract(month from p_today), extract(day from p_today))
        or e.entry_date >= p_today - 730
      )
    order by
      case when (extract(month from e.entry_date), extract(day from e.entry_date)) =
                     (extract(month from p_today), extract(day from p_today))
        then 0 else 1 end,
      pg_catalog.md5(p_seed || ':' || e.id::text),
      e.entry_date desc, e.id desc
    limit p_limit;
end;
$$;
revoke all on function public.dd_home_memory_candidates(date, text, integer) from public, anon;
grant execute on function public.dd_home_memory_candidates(date, text, integer) to authenticated;

-- Legacy clients may still send a false preference. Keep their API compatible,
-- but make comment notifications one always-on inbox for every publication.
alter table deardaily_private.comment_discussions
  alter column notifications_enabled set default true;
update deardaily_private.comment_discussions
  set notifications_enabled = true
  where not notifications_enabled;
create index if not exists comment_notifications_unread_recipient
  on deardaily_private.comment_notifications(recipient_id, created_at desc, id desc)
  where read_at is null;

create or replace function deardaily_private.create_comment_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_mode text;
begin
  select d.owner_id, d.access_mode into v_owner, v_mode
  from deardaily_private.comment_discussions d
  where d.id = new.discussion_id and d.active_publication;
  if not found or v_mode not in ('both', 'named')
     or (new.author_id is not null and new.author_id = v_owner) then
    return new;
  end if;
  if exists (
    select 1 from deardaily_private.comment_blocks b
    where (b.blocker_id = v_owner and b.blocked_id = new.author_id)
       or (b.blocker_id = new.author_id and b.blocked_id = v_owner)
  ) then
    return new;
  end if;
  insert into deardaily_private.comment_notifications(
    recipient_id, discussion_id, comment_id, created_at
  ) values (v_owner, new.discussion_id, new.id, pg_catalog.clock_timestamp())
  on conflict (recipient_id, comment_id) do nothing;
  return new;
end;
$$;
revoke all on function deardaily_private.create_comment_notification() from public, anon, authenticated;

create or replace function public.dd_set_story_comment_settings(
  p_story_id uuid, p_mode text, p_notifications boolean,
  p_confirm_reopen boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_discussion uuid; v_current text; v_count bigint;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_story_id is null or p_mode not in ('both', 'named', 'paused', 'off')
     or p_mode is null or p_notifications is null then
    raise exception 'Invalid story comment settings' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_story_id::text, 1));
  perform 1 from public.public_stories s
    where s.id = p_story_id and s.user_id = v_actor;
  if not found then raise exception 'Story settings unavailable' using errcode = '42501'; end if;
  select d.id, d.access_mode into v_discussion, v_current
    from deardaily_private.comment_discussions d
    where d.story_id = p_story_id and d.owner_id = v_actor and d.active_publication
    for update;
  if not found then raise exception 'Story settings unavailable' using errcode = '42501'; end if;
  if v_current = 'off' and p_mode in ('both', 'named', 'paused') then
    select count(*) into v_count from deardaily_private.story_comments c
      where c.discussion_id = v_discussion;
    if v_count > 0 and coalesce(p_confirm_reopen, false) is not true then
      raise exception 'Confirm before reopening this conversation' using errcode = '22023';
    end if;
  end if;
  update deardaily_private.comment_discussions
    set access_mode = p_mode, notifications_enabled = true, updated_at = now()
    where id = v_discussion;
  return jsonb_build_object('is_owner', true, 'mode', p_mode, 'notifications_enabled', true);
end;
$$;

create or replace function public.dd_restore_previous_comment_discussion(
  p_story_id uuid, p_previous_discussion_id uuid, p_mode text,
  p_notifications boolean, p_confirm_reopen boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_current uuid; v_previous uuid; v_count bigint;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_story_id is null or p_previous_discussion_id is null
     or p_mode not in ('both', 'named', 'paused', 'off')
     or p_mode is null or p_notifications is null then
    raise exception 'Invalid restoration request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_story_id::text, 1));
  perform 1 from public.public_stories s where s.id = p_story_id and s.user_id = v_actor;
  if not found then raise exception 'Story settings unavailable' using errcode = '42501'; end if;
  select d.id into v_current from deardaily_private.comment_discussions d
    where d.story_id = p_story_id and d.owner_id = v_actor and d.active_publication for update;
  select d.id into v_previous from deardaily_private.comment_discussions d
    where d.id = p_previous_discussion_id and d.story_id = p_story_id
      and d.owner_id = v_actor and not d.active_publication
      and d.detached_reason = 'unpublished'
      and not exists (select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id)
    for update;
  if v_current is null or v_previous is null then
    raise exception 'Conversation restoration unavailable' using errcode = '42501';
  end if;
  select count(*) into v_count from deardaily_private.story_comments c where c.discussion_id = v_previous;
  if v_count > 0 and p_mode in ('both', 'named', 'paused')
     and coalesce(p_confirm_reopen, false) is not true then
    raise exception 'Confirm before reopening this conversation' using errcode = '22023';
  end if;
  update deardaily_private.comment_discussions
    set active_publication = false, detached_reason = 'replaced', access_mode = 'off',
        notifications_enabled = true, updated_at = now()
    where id = v_current;
  update deardaily_private.comment_discussions
    set active_publication = true, detached_reason = null,
        publication_generation = gen_random_uuid(), access_mode = p_mode,
        notifications_enabled = true, updated_at = now()
    where id = v_previous;
  return jsonb_build_object('is_owner', true, 'mode', p_mode, 'notifications_enabled', true);
end;
$$;

create or replace function public.dd_set_comment_subscription(p_story_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_thread uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_story_id is null or p_enabled is null then
    raise exception 'Invalid notification preference' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_story_id::text, 1));
  select d.id into v_thread from public.public_stories s
    join deardaily_private.comment_discussions d
      on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
    where s.id = p_story_id and s.user_id = v_actor for update of d;
  if not found then raise exception 'Story notifications unavailable' using errcode = '42501'; end if;
  update deardaily_private.comment_discussions
    set notifications_enabled = true, updated_at = now()
    where id = v_thread and owner_id = v_actor and active_publication;
end;
$$;

create or replace function public.dd_my_comment_notifications(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_items jsonb;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Invalid notification page' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'story_id', d.story_id, 'story_title', s.title,
    'created_at', n.created_at, 'read_at', n.read_at
  ) order by n.created_at desc, n.id desc), '[]'::jsonb)
  into v_items
  from (
    select n.* from deardaily_private.comment_notifications n
    join deardaily_private.comment_discussions d0 on d0.id = n.discussion_id
    join public.public_stories s0 on s0.id = d0.story_id and s0.user_id = d0.owner_id
    join deardaily_private.story_comments c0 on c0.id = n.comment_id and c0.discussion_id = d0.id
    where n.recipient_id = v_actor and d0.active_publication and d0.access_mode in ('both','named')
      and c0.state = 'visible' and c0.body is not null
      and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
      and not exists (select 1 from deardaily_private.removed_stories r where r.story_id = d0.story_id)
      and c0.author_id is distinct from v_actor
      and not exists (select 1 from deardaily_private.comment_blocks b where
        (b.blocker_id = v_actor and b.blocked_id = c0.author_id) or
        (b.blocker_id = c0.author_id and b.blocked_id = v_actor))
    order by n.created_at desc, n.id desc limit p_limit
  ) n
  join deardaily_private.comment_discussions d on d.id = n.discussion_id
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id;
  return coalesce(v_items, '[]'::jsonb);
end;
$$;

create function public.dd_my_comment_notification_page(
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_items jsonb; v_more boolean; v_next_at timestamptz; v_next_id uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_limit is null or p_limit < 1 or p_limit > 50
     or ((p_before_created_at is null) <> (p_before_id is null)) then
    raise exception 'Invalid notification page' using errcode = '22023';
  end if;
  with eligible as (
    select n.id as notification_id, n.created_at as notification_created_at,
      n.read_at, d.story_id, c.id as comment_id, c.parent_id, c.body,
      c.created_at as comment_created_at,
      s.title as story_title,
      case when c.attribution_mode = 'named' and p.user_id is not null
          and p.visible and p.comment_identity_epoch = c.identity_epoch then
        jsonb_build_object('kind','named','display_name',p.display_name,
          'username',p.username,'avatar',p.avatar)
        else jsonb_build_object('kind','anonymous','label','Anonymous') end as author
    from deardaily_private.comment_notifications n
    join deardaily_private.comment_discussions d
      on d.id = n.discussion_id and d.active_publication and d.access_mode in ('both','named')
    join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
    join deardaily_private.story_comments c on c.id = n.comment_id and c.discussion_id = d.id
    left join public.public_profiles p on p.user_id = c.author_id
      and c.attribution_mode = 'named'
    where n.recipient_id = v_actor and c.state = 'visible' and c.body is not null
      and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
      and not exists (select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id)
      and c.author_id is distinct from v_actor
      and not exists (select 1 from deardaily_private.comment_blocks b where
        (b.blocker_id = v_actor and b.blocked_id = c.author_id) or
        (b.blocker_id = c.author_id and b.blocked_id = v_actor))
      and (p_before_id is null or (n.created_at, n.id) < (p_before_created_at, p_before_id))
  ), page as (
    select * from eligible order by notification_created_at desc, notification_id desc
    limit p_limit + 1
  ), limited as (
    select * from page order by notification_created_at desc, notification_id desc limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', notification_id, 'story_id', story_id, 'story_title', story_title,
    'comment_id', comment_id, 'parent_id', parent_id, 'body', body, 'author', author,
    'created_at', comment_created_at, 'notification_created_at', notification_created_at,
    'read_at', read_at
  ) order by notification_created_at desc, notification_id desc), '[]'::jsonb),
    (select count(*) > p_limit from page),
    (select notification_created_at from limited order by notification_created_at asc, notification_id asc limit 1),
    (select notification_id from limited order by notification_created_at asc, notification_id asc limit 1)
  into v_items, v_more, v_next_at, v_next_id
  from limited;
  return jsonb_build_object('items', v_items, 'has_more', coalesce(v_more,false),
    'next_cursor', case when coalesce(v_more,false) and v_next_id is not null
      then jsonb_build_object('created_at',v_next_at,'id',v_next_id) else null end);
end;
$$;

create function public.dd_comment_notifications_unread_count()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_count bigint;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  select count(*) into v_count
  from deardaily_private.comment_notifications n
  join deardaily_private.comment_discussions d
    on d.id = n.discussion_id and d.active_publication and d.access_mode in ('both','named')
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  join deardaily_private.story_comments c on c.id = n.comment_id and c.discussion_id = d.id
  where n.recipient_id = v_actor and n.read_at is null
    and c.state = 'visible' and c.body is not null and c.author_id is distinct from v_actor
    and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
    and not exists (select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id)
    and not exists (select 1 from deardaily_private.comment_blocks b where
      (b.blocker_id = v_actor and b.blocked_id = c.author_id) or
      (b.blocker_id = c.author_id and b.blocked_id = v_actor));
  return least(v_count, 2147483647)::integer;
end;
$$;

create function public.dd_my_comment_notification_target(p_comment_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_item jsonb;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_comment_id is null then return null; end if;
  select jsonb_build_object(
    'story_id', d.story_id, 'thread_id', d.id, 'comment_id', c.id,
    'parent_id', c.parent_id, 'story_title', s.title, 'body', c.body,
    'created_at', c.created_at,
    'author', case when c.attribution_mode = 'named' and p.user_id is not null
        and p.visible and p.comment_identity_epoch = c.identity_epoch then
      jsonb_build_object('kind','named','display_name',p.display_name,
        'username',p.username,'avatar',p.avatar)
      else jsonb_build_object('kind','anonymous','label','Anonymous') end
  ) into v_item
  from deardaily_private.comment_notifications n
  join deardaily_private.comment_discussions d
    on d.id = n.discussion_id and d.active_publication and d.access_mode in ('both','named')
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  join deardaily_private.story_comments c on c.id = n.comment_id and c.discussion_id = d.id
  left join public.public_profiles p on p.user_id = c.author_id and c.attribution_mode = 'named'
  where n.recipient_id = v_actor and n.comment_id = p_comment_id
    and c.state = 'visible' and c.body is not null
    and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
    and not exists (select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id)
    and c.author_id is distinct from v_actor
    and not exists (select 1 from deardaily_private.comment_blocks b where
      (b.blocker_id = v_actor and b.blocked_id = c.author_id) or
      (b.blocker_id = c.author_id and b.blocked_id = v_actor));
  return v_item;
end;
$$;

revoke all on function public.dd_my_comment_notification_page(timestamptz, uuid, integer) from public, anon;
revoke all on function public.dd_comment_notifications_unread_count() from public, anon;
revoke all on function public.dd_my_comment_notification_target(uuid) from public, anon;
grant execute on function public.dd_my_comment_notification_page(timestamptz, uuid, integer) to authenticated;
grant execute on function public.dd_comment_notifications_unread_count() to authenticated;
grant execute on function public.dd_my_comment_notification_target(uuid) to authenticated;
