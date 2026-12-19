-- DearDaily Web v1.1.0 comments. Additive and fail-closed: every existing and
-- future publication starts with comments Off, and the global switch starts Off.
create table deardaily_private.comment_rollout (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into deardaily_private.comment_rollout(singleton, enabled)
values (true, false);

create table deardaily_private.comment_discussions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.journal_entries(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  publication_generation uuid not null default gen_random_uuid(),
  active_publication boolean not null default true,
  detached_reason text check (
    detached_reason is null or detached_reason in ('unpublished', 'moderation', 'replaced')
  ),
  access_mode text not null default 'off' check (
    access_mode in ('both', 'named', 'paused', 'off')
  ),
  notifications_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (active_publication = (detached_reason is null))
);
create unique index comment_discussion_current_publication
  on deardaily_private.comment_discussions(story_id)
  where active_publication;
create index comment_discussion_owner
  on deardaily_private.comment_discussions(owner_id, story_id, created_at desc);

create table deardaily_private.story_comments (
  id uuid primary key default gen_random_uuid(),
  discussion_id uuid not null references deardaily_private.comment_discussions(id) on delete cascade,
  parent_id uuid references deardaily_private.story_comments(id) on delete set null,
  author_id uuid references auth.users(id) on delete set null,
  body text,
  attribution_mode text not null default 'anonymous' check (
    attribution_mode in ('anonymous', 'named')
  ),
  identity_epoch uuid,
  state text not null default 'visible' check (
    state in ('visible', 'hidden', 'deleted', 'removed')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (body is null or (char_length(body) <= 1000 and octet_length(body) <= 4000)),
  check (state not in ('deleted', 'removed') or body is null),
  check (attribution_mode <> 'named' or identity_epoch is not null)
);
create index story_comments_thread_order
  on deardaily_private.story_comments(discussion_id, parent_id, created_at, id)
  where state = 'visible' and body is not null;
create index story_comments_author_order
  on deardaily_private.story_comments(author_id, created_at desc, id desc);
create index story_comments_parent_order
  on deardaily_private.story_comments(discussion_id, parent_id, created_at, id)
  where parent_id is not null and state = 'visible' and body is not null;

create table deardaily_private.comment_requests (
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  payload_digest bytea not null check (octet_length(payload_digest) = 32),
  story_id uuid references public.journal_entries(id) on delete set null,
  discussion_id uuid references deardaily_private.comment_discussions(id) on delete set null,
  comment_id uuid references deardaily_private.story_comments(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (actor_id, request_id)
);
create index comment_requests_recent on deardaily_private.comment_requests(actor_id, created_at desc);

create table deardaily_private.comment_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  comment_id uuid references deardaily_private.story_comments(id) on delete set null,
  discussion_id uuid references deardaily_private.comment_discussions(id) on delete set null,
  reason text not null check (
    reason in ('harassment', 'hate', 'personal_information', 'spam', 'other')
  ),
  explanation text not null default '' check (
    char_length(explanation) <= 500 and octet_length(explanation) <= 2000
  ),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (reporter_id, comment_id)
);
create index comment_reports_reporter_time
  on deardaily_private.comment_reports(reporter_id, created_at desc);
create index comment_reports_queue
  on deardaily_private.comment_reports(created_at desc, id desc)
  where resolved_at is null;

create table deardaily_private.comment_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  receipt uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index comment_blocks_blocked on deardaily_private.comment_blocks(blocked_id, blocker_id);

create table deardaily_private.comment_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  discussion_id uuid not null references deardaily_private.comment_discussions(id) on delete cascade,
  comment_id uuid not null references deardaily_private.story_comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_id, comment_id)
);
create index comment_notifications_recipient
  on deardaily_private.comment_notifications(recipient_id, created_at desc, id desc);

create table deardaily_private.comment_moderation_audit (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references deardaily_private.comment_reports(id) on delete set null,
  target_comment_id uuid,
  story_ref uuid,
  moderator_id uuid references auth.users(id) on delete set null,
  decision text not null check (decision in ('dismiss', 'remove')),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index comment_moderation_audit_time
  on deardaily_private.comment_moderation_audit(created_at desc);

alter table deardaily_private.comment_rollout enable row level security;
alter table deardaily_private.comment_rollout force row level security;
alter table deardaily_private.comment_discussions enable row level security;
alter table deardaily_private.comment_discussions force row level security;
alter table deardaily_private.story_comments enable row level security;
alter table deardaily_private.story_comments force row level security;
alter table deardaily_private.comment_requests enable row level security;
alter table deardaily_private.comment_requests force row level security;
alter table deardaily_private.comment_reports enable row level security;
alter table deardaily_private.comment_reports force row level security;
alter table deardaily_private.comment_blocks enable row level security;
alter table deardaily_private.comment_blocks force row level security;
alter table deardaily_private.comment_notifications enable row level security;
alter table deardaily_private.comment_notifications force row level security;
alter table deardaily_private.comment_moderation_audit enable row level security;
alter table deardaily_private.comment_moderation_audit force row level security;
revoke all on deardaily_private.comment_rollout,
  deardaily_private.comment_discussions,
  deardaily_private.story_comments,
  deardaily_private.comment_requests,
  deardaily_private.comment_reports,
  deardaily_private.comment_blocks,
  deardaily_private.comment_notifications,
  deardaily_private.comment_moderation_audit
from public, anon, authenticated;

-- A profile hide or handle change permanently invalidates earlier named
-- comment attribution. Re-enabling a profile never reattaches old comments.
alter table public.public_profiles
  add column comment_identity_epoch uuid not null default gen_random_uuid();
create function deardaily_private.rotate_comment_identity_epoch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.username is distinct from old.username
     or new.display_name is distinct from old.display_name
     or new.avatar is distinct from old.avatar
     or new.visible is distinct from old.visible then
    new.comment_identity_epoch := pg_catalog.gen_random_uuid();
  else
    new.comment_identity_epoch := old.comment_identity_epoch;
  end if;
  return new;
end;
$$;
revoke all on function deardaily_private.rotate_comment_identity_epoch() from public, anon, authenticated;
create trigger rotate_comment_identity_epoch
before update of username, display_name, avatar, visible on public.public_profiles
for each row execute function deardaily_private.rotate_comment_identity_epoch();

-- Public photo consent lives in a separate private settings table. A changed
-- or withdrawn avatar copy is still a changed named identity, so old named
-- comments must lose their association just as they do after a profile edit.
create function deardaily_private.rotate_comment_avatar_epoch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.avatar_copy is null then return new; end if;
  elsif new.avatar_copy is not distinct from old.avatar_copy then
    return new;
  end if;
  update public.public_profiles
    set comment_identity_epoch = pg_catalog.gen_random_uuid()
    where user_id = new.user_id and visible;
  return new;
end;
$$;
revoke all on function deardaily_private.rotate_comment_avatar_epoch() from public, anon, authenticated;
create trigger rotate_comment_avatar_epoch
after insert or update of avatar_copy on public.profile_image_settings
for each row execute function deardaily_private.rotate_comment_avatar_epoch();

create function deardaily_private.require_permanent_account()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_anonymous boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  select u.is_anonymous into v_anonymous
  from auth.users u where u.id = auth.uid();
  if not found or v_anonymous is distinct from false then
    raise exception 'A permanent account is required' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;
revoke all on function deardaily_private.require_permanent_account() from public, anon, authenticated;

create function deardaily_private.require_comment_moderator()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_actor uuid;
begin
  v_actor := deardaily_private.require_permanent_account();
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or not exists (
       select 1 from deardaily_private.moderators m where m.user_id = v_actor
     ) then
    raise exception 'Verified moderator session required' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;
revoke all on function deardaily_private.require_comment_moderator() from public, anon, authenticated;

create function deardaily_private.comment_payload_digest(
  p_request uuid, p_story uuid, p_thread uuid, p_parent uuid,
  p_body text, p_mode text, p_identity_epoch uuid
)
returns bytea language sql immutable security invoker set search_path = '' as $$
  select pg_catalog.sha256(pg_catalog.convert_to(
    p_request::text || E'\x1f' || p_story::text || E'\x1f' || p_thread::text ||
    E'\x1f' || coalesce(p_parent::text, '') || E'\x1f' || p_mode || E'\x1f' ||
    coalesce(p_identity_epoch::text, '') || E'\x1f' || p_body,
    'UTF8'
  ));
$$;
revoke all on function deardaily_private.comment_payload_digest(uuid, uuid, uuid, uuid, text, text, uuid) from public, anon, authenticated;

create function deardaily_private.public_comment_json(p_comment uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id,
    'parent_id', c.parent_id,
    'body', c.body,
    'created_at', c.created_at,
    'author', case
      when c.attribution_mode = 'named'
       and p.user_id is not null and p.visible
       and p.comment_identity_epoch = c.identity_epoch then
        jsonb_build_object(
          'kind', 'named', 'display_name', p.display_name,
          'username', p.username, 'avatar', p.avatar
        )
      else jsonb_build_object('kind', 'anonymous', 'label', 'Anonymous')
    end
  ) || case
    when c.attribution_mode = 'named'
     and c.author_id = d.owner_id
     and p.user_id is not null and p.visible
     and p.comment_identity_epoch = c.identity_epoch
     and s.public_username = p.username then jsonb_build_object('writer', true)
    else '{}'::jsonb
  end
  from deardaily_private.story_comments c
  join deardaily_private.comment_discussions d on d.id = c.discussion_id
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  left join public.public_profiles p
    on p.user_id = c.author_id and c.attribution_mode = 'named'
  where c.id = p_comment and c.state = 'visible' and c.body is not null;
$$;
revoke all on function deardaily_private.public_comment_json(uuid) from public, anon, authenticated;

create function deardaily_private.create_story_comment_discussion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into deardaily_private.comment_discussions(story_id, owner_id)
  values (new.id, new.user_id);
  return new;
end;
$$;
revoke all on function deardaily_private.create_story_comment_discussion() from public, anon, authenticated;
create trigger create_story_comment_discussion
after insert on public.public_stories
for each row execute function deardaily_private.create_story_comment_discussion();

create function deardaily_private.lock_story_comment_removal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(old.id::text, 1)
  );
  return old;
end;
$$;
revoke all on function deardaily_private.lock_story_comment_removal() from public, anon, authenticated;
create trigger lock_story_comment_removal
before delete on public.public_stories
for each row execute function deardaily_private.lock_story_comment_removal();

create function deardaily_private.detach_story_comment_discussion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_reason text;
begin
  v_reason := case when exists (
    select 1 from deardaily_private.removed_stories r where r.story_id = old.id
  ) then 'moderation' else 'unpublished' end;
  update deardaily_private.comment_discussions d
    set active_publication = false,
        detached_reason = v_reason,
        access_mode = 'off',
        updated_at = now()
    where d.story_id = old.id and d.owner_id = old.user_id
      and d.active_publication;
  return old;
end;
$$;
revoke all on function deardaily_private.detach_story_comment_discussion() from public, anon, authenticated;
create trigger detach_story_comment_discussion
after delete on public.public_stories
for each row execute function deardaily_private.detach_story_comment_discussion();

-- Older publication clients safely create a closed discussion through the
-- same insert trigger. Existing publications are also initialized Off.
insert into deardaily_private.comment_discussions(story_id, owner_id)
select s.id, s.user_id
from public.public_stories s
where not exists (
  select 1 from deardaily_private.comment_discussions d
  where d.story_id = s.id and d.active_publication
);

create function deardaily_private.create_comment_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_enabled boolean; v_mode text;
begin
  select d.owner_id, d.notifications_enabled, d.access_mode
    into v_owner, v_enabled, v_mode
  from deardaily_private.comment_discussions d
  where d.id = new.discussion_id and d.active_publication;
  if not found or not v_enabled or v_mode not in ('both', 'named')
     or new.author_id is null or new.author_id = v_owner then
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
    recipient_id, discussion_id, comment_id
  ) values (v_owner, new.discussion_id, new.id)
  on conflict (recipient_id, comment_id) do nothing;
  return new;
end;
$$;
revoke all on function deardaily_private.create_comment_notification() from public, anon, authenticated;
create trigger create_comment_notification
after insert on deardaily_private.story_comments
for each row execute function deardaily_private.create_comment_notification();

-- Account deletion erases the user's retained comment text and named link
-- before auth.users cascades. Replies by others can retain a neutral parent.
create function deardaily_private.scrub_deleted_account_comments()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update deardaily_private.story_comments c
    set body = null,
        attribution_mode = 'anonymous',
        identity_epoch = null,
        state = 'deleted',
        updated_at = now()
    where c.author_id = old.id;
  return old;
end;
$$;
revoke all on function deardaily_private.scrub_deleted_account_comments() from public, anon, authenticated;
create trigger scrub_deleted_account_comments
before delete on auth.users
for each row execute function deardaily_private.scrub_deleted_account_comments();

create function public.dd_comments_rollout_enabled()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  return coalesce((
    select r.enabled from deardaily_private.comment_rollout r where r.singleton
  ), false);
end;
$$;

create function public.dd_set_comments_rollout(p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform deardaily_private.require_owner();
  if p_enabled is null then
    raise exception 'Invalid rollout state' using errcode = '22023';
  end if;
  update deardaily_private.comment_rollout
    set enabled = p_enabled, updated_by = auth.uid(), updated_at = now()
    where singleton;
  if not found then
    raise exception 'Comments rollout unavailable' using errcode = '55000';
  end if;
end;
$$;

create function public.dd_current_public_identity()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_result jsonb;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  select jsonb_build_object(
    'display_name', p.display_name,
    'username', p.username,
    'avatar', p.avatar,
    'identity_epoch', p.comment_identity_epoch
  ) into v_result
  from public.public_profiles p
  where p.user_id = v_actor and p.visible;
  return v_result;
end;
$$;

create function public.dd_owner_comment_settings(p_story_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_discussion uuid; v_mode text; v_notifications boolean;
  v_restorable jsonb;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  select d.id, d.access_mode, d.notifications_enabled
    into v_discussion, v_mode, v_notifications
  from public.public_stories s
  join deardaily_private.comment_discussions d
    on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
  where s.id = p_story_id and s.user_id = v_actor;
  if not found then
    return jsonb_build_object('is_owner', false);
  end if;
  select coalesce(jsonb_agg(q), '[]'::jsonb) into v_restorable
  from (
    select d.id, d.created_at
    from deardaily_private.comment_discussions d
    where d.story_id = p_story_id and d.owner_id = v_actor
      and not d.active_publication and d.detached_reason = 'unpublished'
      and not exists (
        select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id
      )
    order by d.created_at desc, d.id desc limit 5
  ) q;
  return jsonb_build_object(
    'is_owner', true,
    'discussion_id', v_discussion,
    'mode', v_mode,
    'notifications_enabled', v_notifications,
    'restorable_discussions', v_restorable
  );
end;
$$;

create function public.dd_set_story_comment_settings(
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
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_story_id::text, 1)
  );
  perform 1 from public.public_stories s
    where s.id = p_story_id and s.user_id = v_actor;
  if not found then
    raise exception 'Story settings unavailable' using errcode = '42501';
  end if;
  select d.id, d.access_mode into v_discussion, v_current
  from deardaily_private.comment_discussions d
  where d.story_id = p_story_id and d.owner_id = v_actor and d.active_publication
  for update;
  if not found then
    raise exception 'Story settings unavailable' using errcode = '42501';
  end if;
  if v_current = 'off' and p_mode in ('both', 'named', 'paused') then
    select count(*) into v_count from deardaily_private.story_comments c
      where c.discussion_id = v_discussion;
    if v_count > 0 and coalesce(p_confirm_reopen, false) is not true then
      raise exception 'Confirm before reopening this conversation' using errcode = '22023';
    end if;
  end if;
  update deardaily_private.comment_discussions
    set access_mode = p_mode,
        notifications_enabled = p_notifications,
        updated_at = now()
    where id = v_discussion;
  return jsonb_build_object(
    'is_owner', true,
    'mode', p_mode,
    'notifications_enabled', p_notifications
  );
end;
$$;

create function public.dd_restore_previous_comment_discussion(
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
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_story_id::text, 1)
  );
  perform 1 from public.public_stories s
    where s.id = p_story_id and s.user_id = v_actor;
  if not found then
    raise exception 'Story settings unavailable' using errcode = '42501';
  end if;
  select d.id into v_current from deardaily_private.comment_discussions d
    where d.story_id = p_story_id and d.owner_id = v_actor and d.active_publication
    for update;
  select d.id into v_previous from deardaily_private.comment_discussions d
    where d.id = p_previous_discussion_id and d.story_id = p_story_id
      and d.owner_id = v_actor and not d.active_publication
      and d.detached_reason = 'unpublished'
      and not exists (
        select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id
      )
    for update;
  if v_current is null or v_previous is null then
    raise exception 'Conversation restoration unavailable' using errcode = '42501';
  end if;
  select count(*) into v_count from deardaily_private.story_comments c
    where c.discussion_id = v_previous;
  if v_count > 0 and p_mode in ('both', 'named', 'paused')
     and coalesce(p_confirm_reopen, false) is not true then
    raise exception 'Confirm before reopening this conversation' using errcode = '22023';
  end if;
  update deardaily_private.comment_discussions
    set active_publication = false, detached_reason = 'replaced',
        access_mode = 'off', notifications_enabled = false, updated_at = now()
    where id = v_current;
  update deardaily_private.comment_discussions
    set active_publication = true, detached_reason = null,
        publication_generation = gen_random_uuid(),
        access_mode = p_mode, notifications_enabled = p_notifications,
        updated_at = now()
    where id = v_previous;
  return jsonb_build_object('is_owner', true, 'mode', p_mode,
    'notifications_enabled', p_notifications);
end;
$$;

create function public.dd_get_comment_roots(
  p_story_id uuid, p_thread_id uuid default null, p_sort text default 'newest',
  p_cursor_created_at timestamptz default null, p_cursor_id uuid default null,
  p_limit integer default 10
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_enabled boolean; v_thread uuid; v_mode text; v_generation uuid;
  v_story_byline text; v_rows jsonb; v_has_more boolean; v_total bigint;
  v_cursor_created timestamptz; v_cursor_id uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  if p_story_id is null or p_limit is null or p_limit < 1 or p_limit > 20
     or p_sort not in ('newest', 'oldest') or p_sort is null
     or ((p_cursor_created_at is null) <> (p_cursor_id is null)) then
    raise exception 'Invalid comment page' using errcode = '22023';
  end if;
  select r.enabled into v_enabled from deardaily_private.comment_rollout r
    where r.singleton;
  if not coalesce(v_enabled, false) then
    return jsonb_build_object('available', false);
  end if;
  select d.id, d.access_mode, d.publication_generation, s.public_username
    into v_thread, v_mode, v_generation, v_story_byline
  from public.public_stories s
  join deardaily_private.comment_discussions d
    on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
  where s.id = p_story_id
    and d.access_mode <> 'off'
    and (p_thread_id is null or d.id = p_thread_id)
    and not exists (
      select 1 from deardaily_private.removed_stories r where r.story_id = s.id
    );
  if not found then
    return jsonb_build_object('available', false);
  end if;
  select count(*) into v_total
    from deardaily_private.story_comments c
    where c.discussion_id = v_thread and c.state = 'visible' and c.body is not null;

  with page as (
    select c.*
    from deardaily_private.story_comments c
    where c.discussion_id = v_thread and c.parent_id is null
      and (
        (c.state = 'visible' and c.body is not null)
        or exists (
          select 1 from deardaily_private.story_comments child
          where child.discussion_id = v_thread and child.parent_id = c.id
            and child.state = 'visible' and child.body is not null
        )
      )
      and (p_cursor_id is null or
        (p_sort = 'newest' and (c.created_at, c.id) < (p_cursor_created_at, p_cursor_id)) or
        (p_sort = 'oldest' and (c.created_at, c.id) > (p_cursor_created_at, p_cursor_id)))
    order by
      case when p_sort = 'newest' then c.created_at end desc,
      case when p_sort = 'newest' then c.id end desc,
      case when p_sort = 'oldest' then c.created_at end asc,
      case when p_sort = 'oldest' then c.id end asc
    limit p_limit + 1
  ), limited as (
    select * from page
    order by
      case when p_sort = 'newest' then created_at end desc,
      case when p_sort = 'newest' then id end desc,
      case when p_sort = 'oldest' then created_at end asc,
      case when p_sort = 'oldest' then id end asc
    limit p_limit
  ), counts as (
    select c.parent_id, count(*)::integer as reply_count
    from deardaily_private.story_comments c
    where c.discussion_id = v_thread and c.parent_id is not null
      and c.state = 'visible' and c.body is not null
      and c.parent_id in (select id from limited)
    group by c.parent_id
  )
  select
    coalesce(jsonb_agg(
      case when c.state = 'visible' and c.body is not null then
        jsonb_build_object(
          'id', c.id, 'parent_id', null, 'body', c.body, 'created_at', c.created_at,
          'author', case
            when c.attribution_mode = 'named' and p.user_id is not null
             and p.visible and p.comment_identity_epoch = c.identity_epoch then
              jsonb_build_object('kind', 'named', 'display_name', p.display_name,
                'username', p.username, 'avatar', p.avatar)
            else jsonb_build_object('kind', 'anonymous', 'label', 'Anonymous') end,
          'reply_count', coalesce(counts.reply_count, 0),
          'has_more_replies', coalesce(counts.reply_count, 0) > 3
        ) || case when c.attribution_mode = 'named' and c.author_id = (
          select d.owner_id from deardaily_private.comment_discussions d where d.id = v_thread
        ) and p.user_id is not null and p.visible
          and p.comment_identity_epoch = c.identity_epoch
          and v_story_byline = p.username then jsonb_build_object('writer', true)
          else '{}'::jsonb end
      else jsonb_build_object('id', c.id, 'parent_id', null,
        'removed_placeholder', true, 'body', 'Comment removed', 'created_at', c.created_at,
        'reply_count', coalesce(counts.reply_count, 0), 'has_more_replies', coalesce(counts.reply_count, 0) > 3)
      end
      order by
        case when p_sort = 'newest' then c.created_at end desc,
        case when p_sort = 'newest' then c.id end desc,
        case when p_sort = 'oldest' then c.created_at end asc,
        case when p_sort = 'oldest' then c.id end asc
    ), '[]'::jsonb)
  into v_rows
  from limited c
  left join counts on counts.parent_id = c.id
  left join public.public_profiles p
    on p.user_id = c.author_id and c.attribution_mode = 'named';

  select exists(select 1 from (
    select c.id from deardaily_private.story_comments c
    where c.discussion_id = v_thread and c.parent_id is null
      and ((c.state = 'visible' and c.body is not null) or exists (
        select 1 from deardaily_private.story_comments child
        where child.discussion_id = v_thread and child.parent_id = c.id
          and child.state = 'visible' and child.body is not null
      ))
      and (p_cursor_id is null or
        (p_sort = 'newest' and (c.created_at, c.id) < (p_cursor_created_at, p_cursor_id)) or
        (p_sort = 'oldest' and (c.created_at, c.id) > (p_cursor_created_at, p_cursor_id)))
    order by
      case when p_sort = 'newest' then c.created_at end desc,
      case when p_sort = 'newest' then c.id end desc,
      case when p_sort = 'oldest' then c.created_at end asc,
      case when p_sort = 'oldest' then c.id end asc
    offset p_limit limit 1
  ) extra) into v_has_more;

  if v_rows <> '[]'::jsonb then
    if p_sort = 'newest' then
      select (x->>'created_at')::timestamptz, (x->>'id')::uuid
        into v_cursor_created, v_cursor_id from jsonb_array_elements(v_rows) x
        order by (x->>'created_at')::timestamptz asc, (x->>'id')::uuid asc limit 1;
    else
      select (x->>'created_at')::timestamptz, (x->>'id')::uuid
        into v_cursor_created, v_cursor_id from jsonb_array_elements(v_rows) x
        order by (x->>'created_at')::timestamptz desc, (x->>'id')::uuid desc limit 1;
    end if;
  end if;
  return jsonb_build_object(
    'available', true, 'thread_id', v_thread, 'generation', v_generation,
    'mode', v_mode, 'total_count', v_total, 'roots', v_rows,
    'has_more', v_has_more,
    'next_cursor', case when v_has_more and v_cursor_id is not null then
      jsonb_build_object('created_at', v_cursor_created, 'id', v_cursor_id)
      else null end
  );
end;
$$;

create function public.dd_get_comment_replies(
  p_story_id uuid, p_thread_id uuid, p_parent_id uuid,
  p_after_created_at timestamptz default null, p_after_id uuid default null,
  p_limit integer default 3
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_enabled boolean; v_mode text; v_byline text; v_rows jsonb;
  v_has_more boolean; v_total integer; v_cursor_created timestamptz; v_cursor_id uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  if p_story_id is null or p_thread_id is null or p_parent_id is null
     or p_limit is null or p_limit < 1 or p_limit > 20
     or ((p_after_created_at is null) <> (p_after_id is null)) then
    raise exception 'Invalid reply page' using errcode = '22023';
  end if;
  select r.enabled into v_enabled from deardaily_private.comment_rollout r where r.singleton;
  if not coalesce(v_enabled, false) then return jsonb_build_object('available', false); end if;
  select d.access_mode, s.public_username into v_mode, v_byline
  from public.public_stories s
  join deardaily_private.comment_discussions d
    on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
  where s.id = p_story_id and d.id = p_thread_id and d.access_mode <> 'off'
    and not exists (select 1 from deardaily_private.removed_stories r where r.story_id = s.id);
  if not found then return jsonb_build_object('available', false); end if;
  if not exists (
    select 1 from deardaily_private.story_comments p
    where p.id = p_parent_id and p.discussion_id = p_thread_id and p.parent_id is null
  ) then return jsonb_build_object('available', false); end if;
  select count(*)::integer into v_total from deardaily_private.story_comments c
    where c.discussion_id = p_thread_id and c.parent_id = p_parent_id
      and c.state = 'visible' and c.body is not null;
  with page as (
    select c.* from deardaily_private.story_comments c
    where c.discussion_id = p_thread_id and c.parent_id = p_parent_id
      and c.state = 'visible' and c.body is not null
      and (p_after_id is null or (c.created_at, c.id) > (p_after_created_at, p_after_id))
    order by c.created_at asc, c.id asc limit p_limit + 1
  ), limited as (
    select * from page order by created_at asc, id asc limit p_limit
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'created_at', c.created_at,
      'author', case
        when c.attribution_mode = 'named' and p.user_id is not null and p.visible
         and p.comment_identity_epoch = c.identity_epoch then
          jsonb_build_object('kind', 'named', 'display_name', p.display_name,
            'username', p.username, 'avatar', p.avatar)
        else jsonb_build_object('kind', 'anonymous', 'label', 'Anonymous') end
    ) || case when c.attribution_mode = 'named' and c.author_id = (
      select d.owner_id from deardaily_private.comment_discussions d where d.id = p_thread_id
    ) and p.user_id is not null and p.visible
      and p.comment_identity_epoch = c.identity_epoch and v_byline = p.username
      then jsonb_build_object('writer', true) else '{}'::jsonb end
    order by c.created_at asc, c.id asc
  ), '[]'::jsonb)
  into v_rows from limited c
  left join public.public_profiles p on p.user_id = c.author_id and c.attribution_mode = 'named';
  select exists(select 1 from (
    select c.id from deardaily_private.story_comments c
    where c.discussion_id = p_thread_id and c.parent_id = p_parent_id
      and c.state = 'visible' and c.body is not null
      and (p_after_id is null or (c.created_at, c.id) > (p_after_created_at, p_after_id))
    order by c.created_at asc, c.id asc offset p_limit limit 1
  ) extra) into v_has_more;
  if v_has_more and v_rows <> '[]'::jsonb then
    select (x->>'created_at')::timestamptz, (x->>'id')::uuid
      into v_cursor_created, v_cursor_id from jsonb_array_elements(v_rows) x
      order by (x->>'created_at')::timestamptz desc, (x->>'id')::uuid desc limit 1;
  end if;
  return jsonb_build_object('available', true, 'replies', v_rows,
    'reply_count', v_total, 'has_more', v_has_more,
    'next_cursor', case when v_has_more and v_cursor_id is not null then
      jsonb_build_object('created_at', v_cursor_created, 'id', v_cursor_id) else null end);
end;
$$;

create function public.dd_comment_viewer_state(
  p_story_id uuid, p_thread_id uuid, p_comment_ids uuid[]
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_permanent boolean := false; v_owner boolean := false;
  v_mode text; v_items jsonb;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  if auth.uid() is null then return jsonb_build_object('permanent', false, 'is_owner', false, 'items', '[]'::jsonb); end if;
  select not u.is_anonymous into v_permanent from auth.users u where u.id = auth.uid();
  v_actor := auth.uid();
  if coalesce(v_permanent, false) then
    select d.owner_id = v_actor, d.access_mode into v_owner, v_mode
    from public.public_stories s
    join deardaily_private.comment_discussions d
      on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
    where s.id = p_story_id and d.id = p_thread_id and d.access_mode <> 'off'
      and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false);
    if not found then v_owner := false; end if;
  end if;
  if p_comment_ids is null or cardinality(p_comment_ids) > 100 then
    raise exception 'Invalid comment state request' using errcode = '22023';
  end if;
  if not coalesce(v_permanent, false) or not coalesce(v_mode in ('both', 'named', 'paused'), false) then
    return jsonb_build_object(
      'permanent', coalesce(v_permanent, false), 'is_owner', false,
      'items', '[]'::jsonb
    );
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'mine', c.author_id = v_actor,
    'reported', exists(select 1 from deardaily_private.comment_reports r
      where r.comment_id = c.id and r.reporter_id = v_actor),
    'blocked', exists(select 1 from deardaily_private.comment_blocks b
      where b.blocker_id = v_actor and b.blocked_id = c.author_id)
  )), '[]'::jsonb) into v_items
  from deardaily_private.story_comments c
  where c.discussion_id = p_thread_id and c.id = any(p_comment_ids)
    and c.state = 'visible' and c.body is not null;
  return jsonb_build_object(
    'permanent', coalesce(v_permanent, false), 'is_owner', coalesce(v_owner, false),
    'mode', v_mode, 'items', v_items
  );
end;
$$;

create function public.dd_post_comment(
  p_story_id uuid, p_thread_id uuid, p_parent_id uuid, p_body text,
  p_mode text, p_request_id uuid, p_identity_epoch uuid default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_body text; v_enabled boolean; v_mode text;
  v_owner uuid; v_identity uuid; v_request deardaily_private.comment_requests%rowtype;
  v_digest bytea; v_comment uuid; v_parent_author uuid;
  v_minute integer; v_day integer; v_oldest timestamptz; v_wait integer;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_story_id is null or p_thread_id is null or p_request_id is null
     or p_mode not in ('anonymous', 'named') or p_mode is null or p_body is null then
    raise exception 'Comment could not be submitted' using errcode = '22023';
  end if;
  v_body := pg_catalog.replace(
    pg_catalog.replace(p_body, E'\r\n', E'\n'), E'\r', E'\n'
  );
  if char_length(v_body) < 1 or char_length(v_body) > 1000
     or octet_length(v_body) > 4000
     or pg_catalog.regexp_replace(
       pg_catalog.translate(v_body,
         U&'\200B\200C\200D\2060\FEFF\00AD\034F\061C\180E\200E\200F\202A\202B\202C\202D\202E\2061\2062\2063\2064\2066\2067\2068\2069',
         ''), '[[:space:][:cntrl:]]', '', 'g'
     ) = '' then
    raise exception 'Write a comment with 1–1000 characters' using errcode = '22023';
  end if;
  if p_mode = 'anonymous' and p_identity_epoch is not null then
    raise exception 'Review the comment identity and try again' using errcode = '22023';
  end if;
  if p_mode = 'named' and p_identity_epoch is null then
    raise exception 'Choose a visible public profile before posting by name' using errcode = '42501';
  end if;
  v_digest := deardaily_private.comment_payload_digest(
    p_request_id, p_story_id, p_thread_id, p_parent_id, v_body, p_mode, p_identity_epoch
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text, 702)
  );
  select * into v_request from deardaily_private.comment_requests r
    where r.actor_id = v_actor and r.request_id = p_request_id;
  if found then
    if v_request.payload_digest is distinct from v_digest then
      raise exception 'The previous submission needs review before editing' using errcode = '23505';
    end if;
    if v_request.discussion_id = p_thread_id and v_request.comment_id is not null
       and exists (
         select 1 from public.public_stories s
         join deardaily_private.comment_discussions d
           on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
         where s.id = p_story_id and d.id = p_thread_id and d.access_mode <> 'off'
           and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
       ) then
      return jsonb_build_object('confirmed', true, 'available', true,
        'comment', deardaily_private.public_comment_json(v_request.comment_id));
    end if;
    return jsonb_build_object('confirmed', true, 'available', false, 'comment', null);
  end if;

  select r.enabled into v_enabled from deardaily_private.comment_rollout r
    where r.singleton for share;
  if not coalesce(v_enabled, false) then
    raise exception 'Comments are unavailable' using errcode = '42501';
  end if;
  -- Profile edits detach public bylines while holding the profile row and then
  -- serialize on the story. Take the profile share lock first to keep the same
  -- profile -> story lock order and avoid an update/post deadlock.
  if p_mode = 'named' then
    select p.comment_identity_epoch into v_identity
    from public.public_profiles p
    where p.user_id = v_actor and p.visible
    for share;
    if not found or v_identity is distinct from p_identity_epoch then
      raise exception 'Your public identity changed. Review the comment before posting' using errcode = '42501';
    end if;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_story_id::text, 1)
  );
  select d.owner_id, d.access_mode into v_owner, v_mode
  from public.public_stories s
  join deardaily_private.comment_discussions d
    on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
  where s.id = p_story_id and d.id = p_thread_id
    and not exists (
      select 1 from deardaily_private.removed_stories r where r.story_id = s.id
    )
  for update of d;
  if not found or v_mode not in ('both', 'named') then
    raise exception 'Comments are closed or unavailable' using errcode = '42501';
  end if;
  if exists (
    select 1 from deardaily_private.publishing_bans b where b.user_id = v_actor
  ) then
    raise exception 'Commenting is unavailable for this account' using errcode = '42501';
  end if;
  if exists (
    select 1 from deardaily_private.comment_blocks b
    where (b.blocker_id = v_owner and b.blocked_id = v_actor)
       or (b.blocker_id = v_actor and b.blocked_id = v_owner)
  ) then
    raise exception 'Interaction is unavailable' using errcode = '42501';
  end if;
  if v_mode = 'named' and p_mode <> 'named' then
    raise exception 'This story requires an explicit named choice' using errcode = '42501';
  end if;
  if p_parent_id is not null then
    select c.author_id into v_parent_author
    from deardaily_private.story_comments c
    where c.id = p_parent_id and c.discussion_id = p_thread_id
      and c.parent_id is null and c.state = 'visible' and c.body is not null
    for update;
    if not found then
      raise exception 'That conversation changed. Your draft is still here' using errcode = '22023';
    end if;
    if v_parent_author is null or exists (
      select 1 from deardaily_private.comment_blocks b
      where (b.blocker_id = v_parent_author and b.blocked_id = v_actor)
         or (b.blocker_id = v_actor and b.blocked_id = v_parent_author)
    ) then
      raise exception 'Interaction is unavailable' using errcode = '42501';
    end if;
  end if;
  select count(*)::integer, min(c.created_at) into v_minute, v_oldest
  from deardaily_private.story_comments c
  where c.author_id = v_actor and c.created_at > now() - interval '1 minute';
  if v_minute >= 5 then
    v_wait := greatest(1, ceil(extract(epoch from v_oldest + interval '1 minute' - now()))::integer);
    raise exception 'Please wait % seconds before commenting again', v_wait using errcode = '54000';
  end if;
  select count(*)::integer, min(c.created_at) into v_day, v_oldest
  from deardaily_private.story_comments c
  where c.author_id = v_actor and c.created_at > now() - interval '24 hours';
  if v_day >= 50 then
    v_wait := greatest(1, ceil(extract(epoch from v_oldest + interval '24 hours' - now()))::integer);
    raise exception 'Please wait % seconds before commenting again', v_wait using errcode = '54000';
  end if;
  insert into deardaily_private.story_comments(
    discussion_id, parent_id, author_id, body, attribution_mode, identity_epoch
  ) values (
    p_thread_id, p_parent_id, v_actor, v_body, p_mode,
    case when p_mode = 'named' then v_identity else null end
  ) returning id into v_comment;
  insert into deardaily_private.comment_requests(
    actor_id, request_id, payload_digest, story_id, discussion_id, comment_id
  ) values (v_actor, p_request_id, v_digest, p_story_id, p_thread_id, v_comment);
  return jsonb_build_object('confirmed', true, 'available', true,
    'comment', deardaily_private.public_comment_json(v_comment));
end;
$$;

create function public.dd_reconcile_comment_request(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_request deardaily_private.comment_requests%rowtype;
  v_available boolean;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_request_id is null then raise exception 'Request unavailable' using errcode = '22023'; end if;
  select * into v_request from deardaily_private.comment_requests r
    where r.actor_id = v_actor and r.request_id = p_request_id;
  if not found then return jsonb_build_object('confirmed', false); end if;
  select exists (
    select 1 from public.public_stories s
    join deardaily_private.comment_discussions d
      on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
    where s.id = v_request.story_id and d.id = v_request.discussion_id
      and d.access_mode <> 'off'
      and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
  ) into v_available;
  if v_available and v_request.comment_id is not null then
    return jsonb_build_object('confirmed', true, 'available', true,
      'comment', deardaily_private.public_comment_json(v_request.comment_id));
  end if;
  return jsonb_build_object('confirmed', true, 'available', false, 'comment', null);
end;
$$;

create function public.dd_delete_own_comment(p_comment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_story uuid; v_thread uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_comment_id is null then raise exception 'Comment unavailable' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text, 702));
  select d.story_id, d.id into v_story, v_thread
  from deardaily_private.story_comments c
  join deardaily_private.comment_discussions d on d.id = c.discussion_id
  where c.id = p_comment_id and c.author_id = v_actor;
  if not found then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_story::text, 1));
  update deardaily_private.story_comments c
    set body = null, state = 'deleted', attribution_mode = 'anonymous',
        identity_epoch = null, updated_at = now()
    where c.id = p_comment_id and c.author_id = v_actor
      and c.discussion_id = v_thread and c.body is not null
      and c.state in ('visible', 'hidden');
end;
$$;

create function public.dd_delete_all_my_comments()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_story uuid; v_count integer := 0; v_one integer;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text, 702));
  for v_story in
    select distinct d.story_id
    from deardaily_private.story_comments c
    join deardaily_private.comment_discussions d on d.id = c.discussion_id
    where c.author_id = v_actor and c.body is not null
    order by d.story_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_story::text, 1));
    update deardaily_private.story_comments c
      set body = null, state = 'deleted', attribution_mode = 'anonymous',
          identity_epoch = null, updated_at = now()
      from deardaily_private.comment_discussions d
      where d.id = c.discussion_id and d.story_id = v_story
        and c.author_id = v_actor and c.body is not null
        and c.state in ('visible', 'hidden');
    get diagnostics v_one = row_count;
    v_count := v_count + v_one;
  end loop;
  return v_count;
end;
$$;

create function public.dd_submit_comment_report(
  p_comment_id uuid, p_reason text, p_explanation text default ''
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_author uuid; v_discussion uuid; v_story uuid;
  v_reports integer; v_oldest timestamptz; v_wait integer;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_comment_id is null or p_reason not in (
    'harassment', 'hate', 'personal_information', 'spam', 'other'
  ) or p_reason is null or p_explanation is null
     or char_length(p_explanation) > 500 or octet_length(p_explanation) > 2000 then
    raise exception 'Invalid report' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_actor::text, 703));
  if exists(select 1 from deardaily_private.comment_reports r
    where r.reporter_id = v_actor and r.comment_id = p_comment_id) then
    raise exception 'Report already received' using errcode = '23505';
  end if;
  select c.author_id, d.id, d.story_id into v_author, v_discussion, v_story
  from deardaily_private.story_comments c
  join deardaily_private.comment_discussions d on d.id = c.discussion_id
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  where c.id = p_comment_id and c.state = 'visible' and c.body is not null
    and d.active_publication and d.access_mode in ('both', 'named', 'paused')
    and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
    and not exists(select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id);
  if not found or v_author is null or v_author = v_actor then
    raise exception 'Report target unavailable' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_story::text, 1));
  select c.author_id, d.id, d.story_id into v_author, v_discussion, v_story
  from deardaily_private.story_comments c
  join deardaily_private.comment_discussions d on d.id = c.discussion_id
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  where c.id = p_comment_id and c.state = 'visible' and c.body is not null
    and c.author_id is not null and d.active_publication
    and d.access_mode in ('both', 'named', 'paused')
    and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
    and not exists(select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id)
  for share of c, d;
  if not found or v_author = v_actor then
    raise exception 'Report target unavailable' using errcode = '22023';
  end if;
  select count(*)::integer, min(r.created_at) into v_reports, v_oldest
  from deardaily_private.comment_reports r
  where r.reporter_id = v_actor and r.created_at > now() - interval '24 hours';
  if v_reports >= 5 then
    v_wait := greatest(1, ceil(extract(epoch from v_oldest + interval '24 hours' - now()))::integer);
    raise exception 'Please wait % seconds before reporting again', v_wait using errcode = '54000';
  end if;
  insert into deardaily_private.comment_reports(
    reporter_id, comment_id, discussion_id, reason, explanation
  ) values (v_actor, p_comment_id, v_discussion, p_reason, btrim(p_explanation));
end;
$$;

create function public.dd_hide_comment(p_comment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_story uuid; v_discussion uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  select d.story_id, d.id into v_story, v_discussion
  from deardaily_private.story_comments c
  join deardaily_private.comment_discussions d on d.id = c.discussion_id
  where c.id = p_comment_id and d.owner_id = v_actor and d.active_publication;
  if not found then raise exception 'Comment unavailable' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_story::text, 1));
  update deardaily_private.story_comments c
    set state = 'hidden', updated_at = now()
    where c.id = p_comment_id and c.discussion_id = v_discussion
      and c.state = 'visible' and c.body is not null
      and exists(select 1 from deardaily_private.comment_discussions d
        where d.id = v_discussion and d.owner_id = v_actor and d.active_publication);
  if not found then raise exception 'Comment unavailable' using errcode = '22023'; end if;
end;
$$;

create function public.dd_block_comment_author(p_comment_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_target uuid; v_story uuid; v_receipt uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  select c.author_id, d.story_id into v_target, v_story
  from deardaily_private.story_comments c
  join deardaily_private.comment_discussions d on d.id = c.discussion_id
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  where c.id = p_comment_id and c.state = 'visible' and c.body is not null
    and d.active_publication and d.access_mode in ('both', 'named', 'paused')
    and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false);
  if not found or v_target is null or v_target = v_actor then
    raise exception 'Block target unavailable' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_story::text, 1));
  select c.author_id, d.story_id into v_target, v_story
  from deardaily_private.story_comments c
  join deardaily_private.comment_discussions d on d.id = c.discussion_id
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  where c.id = p_comment_id and c.state = 'visible' and c.body is not null
    and d.active_publication and d.access_mode in ('both', 'named', 'paused')
    and coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
    and not exists(select 1 from deardaily_private.removed_stories r where r.story_id = d.story_id)
  for share of c, d;
  if not found or v_target is null or v_target = v_actor then
    raise exception 'Block target unavailable' using errcode = '22023';
  end if;
  insert into deardaily_private.comment_blocks(blocker_id, blocked_id)
  values (v_actor, v_target)
  on conflict (blocker_id, blocked_id) do update set blocker_id = excluded.blocker_id
  returning receipt into v_receipt;
  return v_receipt;
end;
$$;

create function public.dd_my_comment_blocks()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  perform deardaily_private.require_permanent_account();
  return coalesce((
    select jsonb_agg(jsonb_build_object('receipt', b.receipt, 'created_at', b.created_at)
      order by b.created_at desc)
    from deardaily_private.comment_blocks b where b.blocker_id = auth.uid()
  ), '[]'::jsonb);
end;
$$;

create function public.dd_unblock_comment_author(p_receipt uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  perform deardaily_private.require_permanent_account();
  if p_receipt is null then raise exception 'Block receipt unavailable' using errcode = '22023'; end if;
  delete from deardaily_private.comment_blocks b
    where b.blocker_id = auth.uid() and b.receipt = p_receipt;
end;
$$;

create function public.dd_comment_moderation_queue(
  p_before timestamptz default null, p_before_id uuid default null,
  p_limit integer default 20
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_items jsonb; v_more boolean; v_cursor timestamptz; v_id uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_comment_moderator();
  if p_limit is null or p_limit < 1 or p_limit > 50
     or ((p_before is null) <> (p_before_id is null)) then
    raise exception 'Invalid moderation page' using errcode = '22023';
  end if;
  with page as (
    select r.id, r.reason, r.explanation, r.created_at, r.comment_id,
      d.story_id, c.body, c.parent_id,
      parent.body as parent_body
    from deardaily_private.comment_reports r
    left join deardaily_private.comment_discussions d on d.id = r.discussion_id
    left join deardaily_private.story_comments c
      on c.id = r.comment_id and c.discussion_id = r.discussion_id
    left join deardaily_private.story_comments parent
      on parent.id = c.parent_id and parent.discussion_id = c.discussion_id
    where r.resolved_at is null and r.comment_id is not null
      and (p_before is null or (r.created_at, r.id) < (p_before, p_before_id))
    order by r.created_at desc, r.id desc limit p_limit + 1
  ), limited as (select * from page order by created_at desc, id desc limit p_limit)
  select coalesce(jsonb_agg(jsonb_build_object(
    'report_id', l.id, 'story_id', l.story_id, 'comment_id', l.comment_id,
    'reason', l.reason, 'explanation', l.explanation, 'created_at', l.created_at,
    'comment_text', l.body, 'parent_text', l.parent_body
  ) order by l.created_at desc, l.id desc), '[]'::jsonb)
  into v_items from limited l;
  select exists(select 1 from (
    select r.id from deardaily_private.comment_reports r
    where r.resolved_at is null and r.comment_id is not null
      and (p_before is null or (r.created_at, r.id) < (p_before, p_before_id))
    order by r.created_at desc, r.id desc offset p_limit limit 1
  ) extra) into v_more;
  if v_more and v_items <> '[]'::jsonb then
    select (x->>'created_at')::timestamptz, (x->>'report_id')::uuid
      into v_cursor, v_id from jsonb_array_elements(v_items) x
      order by (x->>'created_at')::timestamptz asc, (x->>'report_id')::uuid asc limit 1;
  end if;
  return jsonb_build_object('items', v_items, 'has_more', v_more,
    'next_cursor', case when v_more and v_id is not null then
      jsonb_build_object('created_at', v_cursor, 'id', v_id) else null end);
end;
$$;

create function public.dd_moderate_comment(
  p_report_id uuid, p_decision text, p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_comment uuid; v_discussion uuid; v_story uuid; v_state text;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_comment_moderator();
  if p_report_id is null or p_decision not in ('dismiss', 'remove')
     or p_decision is null or p_reason is null
     or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception 'A moderation decision and reason are required' using errcode = '22023';
  end if;
  select r.comment_id, r.discussion_id, d.story_id into v_comment, v_discussion, v_story
  from deardaily_private.comment_reports r
  join deardaily_private.comment_discussions d on d.id = r.discussion_id
  where r.id = p_report_id and r.resolved_at is null
  for update of r;
  if not found or v_comment is null then
    raise exception 'Report already resolved or unavailable' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_story::text, 1));
  select c.state into v_state from deardaily_private.story_comments c
    where c.id = v_comment and c.discussion_id = v_discussion for update;
  if not found then raise exception 'Report target unavailable' using errcode = '22023'; end if;
  if p_decision = 'remove' and v_state in ('visible', 'hidden') then
    update deardaily_private.story_comments c
      set body = null, state = 'removed', attribution_mode = 'anonymous',
          identity_epoch = null, updated_at = now()
      where c.id = v_comment and c.discussion_id = v_discussion;
  end if;
  insert into deardaily_private.comment_moderation_audit(
    report_id, target_comment_id, story_ref, moderator_id, decision, reason
  ) values (p_report_id, v_comment, v_story, v_actor, p_decision, btrim(p_reason));
  update deardaily_private.comment_reports set resolved_at = now()
    where id = p_report_id and resolved_at is null;
  if not found then raise exception 'Report already resolved' using errcode = '40001'; end if;
end;
$$;

create function public.dd_my_comment_notifications(p_limit integer default 20)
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
    select * from deardaily_private.comment_notifications n
    where n.recipient_id = v_actor
    order by n.created_at desc, n.id desc limit p_limit
  ) n
  join deardaily_private.comment_discussions d
    on d.id = n.discussion_id and d.active_publication and d.access_mode <> 'off'
  join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
  join deardaily_private.story_comments c on c.id = n.comment_id and c.discussion_id = d.id
  where coalesce((select r.enabled from deardaily_private.comment_rollout r where r.singleton), false)
    and d.notifications_enabled
    and c.state = 'visible' and c.body is not null
    and not exists (
      select 1 from deardaily_private.comment_blocks b
      where (b.blocker_id = v_actor and b.blocked_id = c.author_id)
         or (b.blocker_id = c.author_id and b.blocked_id = v_actor)
    );
  return coalesce(v_items, '[]'::jsonb);
end;
$$;

create function public.dd_mark_comment_notification_read(p_notification_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  perform deardaily_private.require_permanent_account();
  if p_notification_id is null then return; end if;
  update deardaily_private.comment_notifications n
    set read_at = coalesce(n.read_at, now())
    where n.id = p_notification_id and n.recipient_id = auth.uid();
end;
$$;

create function public.dd_my_comment_subscriptions()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  perform deardaily_private.require_permanent_account();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'story_id', s.id, 'story_title', s.title,
      'notifications_enabled', d.notifications_enabled, 'mode', d.access_mode
    ) order by s.published_at desc, s.id desc)
    from public.public_stories s
    join deardaily_private.comment_discussions d
      on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
    where s.user_id = auth.uid() and d.notifications_enabled
  ), '[]'::jsonb);
end;
$$;

create function public.dd_set_comment_subscription(p_story_id uuid, p_enabled boolean)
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
  select d.id into v_thread
  from public.public_stories s
  join deardaily_private.comment_discussions d
    on d.story_id = s.id and d.owner_id = s.user_id and d.active_publication
  where s.id = p_story_id and s.user_id = v_actor for update of d;
  if not found then raise exception 'Story notifications unavailable' using errcode = '42501'; end if;
  update deardaily_private.comment_discussions
    set notifications_enabled = p_enabled, updated_at = now()
    where id = v_thread and owner_id = v_actor and active_publication;
end;
$$;

create function public.dd_my_comments(
  p_cursor_created_at timestamptz default null, p_cursor_id uuid default null,
  p_limit integer default 50
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_rows jsonb; v_more boolean; v_cursor timestamptz; v_id uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  if p_limit is null or p_limit < 1 or p_limit > 50
     or ((p_cursor_created_at is null) <> (p_cursor_id is null)) then
    raise exception 'Invalid personal comments page' using errcode = '22023';
  end if;
  with page as (
    select c.id, c.body, c.attribution_mode, c.state, c.created_at,
      d.story_id, s.title as story_title
    from deardaily_private.story_comments c
    join deardaily_private.comment_discussions d on d.id = c.discussion_id
    left join public.public_stories s on s.id = d.story_id and s.user_id = d.owner_id
    where c.author_id = v_actor
      and (p_cursor_id is null or (c.created_at, c.id) < (p_cursor_created_at, p_cursor_id))
    order by c.created_at desc, c.id desc limit p_limit + 1
  ), limited as (select * from page order by created_at desc, id desc limit p_limit)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'body', l.body, 'attribution_mode', l.attribution_mode,
    'state', l.state, 'created_at', l.created_at, 'story_id', l.story_id,
    'story_title', l.story_title
  ) order by l.created_at desc, l.id desc), '[]'::jsonb)
  into v_rows from limited l;
  select exists(select 1 from (
    select c.id from deardaily_private.story_comments c
    where c.author_id = v_actor and (p_cursor_id is null or
      (c.created_at, c.id) < (p_cursor_created_at, p_cursor_id))
    order by c.created_at desc, c.id desc offset p_limit limit 1
  ) extra) into v_more;
  if v_more and v_rows <> '[]'::jsonb then
    select (x->>'created_at')::timestamptz, (x->>'id')::uuid
      into v_cursor, v_id from jsonb_array_elements(v_rows) x
      order by (x->>'created_at')::timestamptz asc, (x->>'id')::uuid asc limit 1;
  end if;
  return jsonb_build_object('items', v_rows, 'has_more', v_more,
    'next_cursor', case when v_more and v_id is not null then
      jsonb_build_object('created_at', v_cursor, 'id', v_id) else null end);
end;
$$;

-- Only the account holder receives this explicit data export. It includes the
-- private link to anonymous writing; the UI must present that warning.
create function public.dd_export_my_comments()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid;
begin
  perform pg_catalog.set_config(
    'response.headers', '[{"Cache-Control":"private, no-store, max-age=0"}]', true
  );
  v_actor := deardaily_private.require_permanent_account();
  return jsonb_build_object(
    'warning', 'This private export connects your account to your anonymous comments.',
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'story_id', d.story_id, 'parent_id', c.parent_id,
        'body', c.body, 'attribution_mode', c.attribution_mode,
        'state', c.state, 'created_at', c.created_at
      ) order by c.created_at, c.id)
      from deardaily_private.story_comments c
      join deardaily_private.comment_discussions d on d.id = c.discussion_id
      where c.author_id = v_actor and c.body is not null
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.dd_comments_rollout_enabled() from public, anon, authenticated;
revoke all on function public.dd_set_comments_rollout(boolean) from public, anon, authenticated;
revoke all on function public.dd_current_public_identity() from public, anon, authenticated;
revoke all on function public.dd_owner_comment_settings(uuid) from public, anon, authenticated;
revoke all on function public.dd_set_story_comment_settings(uuid, text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.dd_restore_previous_comment_discussion(uuid, uuid, text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.dd_get_comment_roots(uuid, uuid, text, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.dd_get_comment_replies(uuid, uuid, uuid, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.dd_comment_viewer_state(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.dd_post_comment(uuid, uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.dd_reconcile_comment_request(uuid) from public, anon, authenticated;
revoke all on function public.dd_delete_own_comment(uuid) from public, anon, authenticated;
revoke all on function public.dd_delete_all_my_comments() from public, anon, authenticated;
revoke all on function public.dd_submit_comment_report(uuid, text, text) from public, anon, authenticated;
revoke all on function public.dd_hide_comment(uuid) from public, anon, authenticated;
revoke all on function public.dd_block_comment_author(uuid) from public, anon, authenticated;
revoke all on function public.dd_my_comment_blocks() from public, anon, authenticated;
revoke all on function public.dd_unblock_comment_author(uuid) from public, anon, authenticated;
revoke all on function public.dd_comment_moderation_queue(timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.dd_moderate_comment(uuid, text, text) from public, anon, authenticated;
revoke all on function public.dd_my_comment_notifications(integer) from public, anon, authenticated;
revoke all on function public.dd_mark_comment_notification_read(uuid) from public, anon, authenticated;
revoke all on function public.dd_my_comment_subscriptions() from public, anon, authenticated;
revoke all on function public.dd_set_comment_subscription(uuid, boolean) from public, anon, authenticated;
revoke all on function public.dd_my_comments(timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.dd_export_my_comments() from public, anon, authenticated;

grant execute on function public.dd_comments_rollout_enabled() to anon, authenticated;
grant execute on function public.dd_set_comments_rollout(boolean) to authenticated;
grant execute on function public.dd_current_public_identity() to authenticated;
grant execute on function public.dd_owner_comment_settings(uuid) to authenticated;
grant execute on function public.dd_set_story_comment_settings(uuid, text, boolean, boolean) to authenticated;
grant execute on function public.dd_restore_previous_comment_discussion(uuid, uuid, text, boolean, boolean) to authenticated;
grant execute on function public.dd_get_comment_roots(uuid, uuid, text, timestamptz, uuid, integer) to anon, authenticated;
grant execute on function public.dd_get_comment_replies(uuid, uuid, uuid, timestamptz, uuid, integer) to anon, authenticated;
grant execute on function public.dd_comment_viewer_state(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.dd_post_comment(uuid, uuid, uuid, text, text, uuid, uuid) to authenticated;
grant execute on function public.dd_reconcile_comment_request(uuid) to authenticated;
grant execute on function public.dd_delete_own_comment(uuid) to authenticated;
grant execute on function public.dd_delete_all_my_comments() to authenticated;
grant execute on function public.dd_submit_comment_report(uuid, text, text) to authenticated;
grant execute on function public.dd_hide_comment(uuid) to authenticated;
grant execute on function public.dd_block_comment_author(uuid) to authenticated;
grant execute on function public.dd_my_comment_blocks() to authenticated;
grant execute on function public.dd_unblock_comment_author(uuid) to authenticated;
grant execute on function public.dd_comment_moderation_queue(timestamptz, uuid, integer) to authenticated;
grant execute on function public.dd_moderate_comment(uuid, text, text) to authenticated;
grant execute on function public.dd_my_comment_notifications(integer) to authenticated;
grant execute on function public.dd_mark_comment_notification_read(uuid) to authenticated;
grant execute on function public.dd_my_comment_subscriptions() to authenticated;
grant execute on function public.dd_set_comment_subscription(uuid, boolean) to authenticated;
grant execute on function public.dd_my_comments(timestamptz, uuid, integer) to authenticated;
grant execute on function public.dd_export_my_comments() to authenticated;
