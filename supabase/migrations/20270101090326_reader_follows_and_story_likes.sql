-- Reader relationships are private. A follow refers to one public identity,
-- and a like lives only as long as its published snapshot.
create table deardaily_private.writer_follows (
  reader_id uuid not null references auth.users(id) on delete cascade,
  writer_id uuid not null references public.public_profiles(user_id) on delete cascade,
  primary key (reader_id, writer_id),
  check (reader_id <> writer_id)
);
create index writer_follows_writer on deardaily_private.writer_follows(writer_id);

create table deardaily_private.story_likes (
  story_id uuid not null references public.public_stories(id) on delete cascade,
  reader_id uuid not null references auth.users(id) on delete cascade,
  primary key (story_id, reader_id)
);
create index story_likes_reader on deardaily_private.story_likes(reader_id);

alter table deardaily_private.writer_follows enable row level security;
alter table deardaily_private.writer_follows force row level security;
alter table deardaily_private.story_likes enable row level security;
alter table deardaily_private.story_likes force row level security;
revoke all on deardaily_private.writer_follows, deardaily_private.story_likes
  from public, anon, authenticated;

-- A renamed profile is a new identity, just as for story attribution.
create function deardaily_private.clear_writer_follows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from deardaily_private.writer_follows where writer_id = old.user_id;
  return new;
end;
$$;
revoke all on function deardaily_private.clear_writer_follows() from public, anon, authenticated;
create trigger clear_writer_follows after update of username, visible on public.public_profiles
  for each row when (old.username is distinct from new.username or not new.visible)
  execute function deardaily_private.clear_writer_follows();

-- Only this private layer may read account IDs. Null means read current state.
-- Explicit desired states make retries safe even after a lost response.
create function deardaily_private.writer_follow(handle text, enabled boolean)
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
      values(viewer, writer) on conflict do nothing;
  end if;
  return exists (
    select 1 from deardaily_private.writer_follows
    where reader_id = viewer and writer_id = writer
  );
end;
$$;

create function deardaily_private.story_like(story uuid, enabled boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := deardaily_private.require_permanent_account();
  writer uuid;
begin
  select s.user_id into writer from public.public_stories s where s.id = story for key share;
  if not found then return null; end if;
  if writer = viewer then
    -- Blocked reactions never reach the writer. Keeping the reader response
    -- identical prevents a block from identifying an anonymous story's author.
    return jsonb_build_object('count', (
      select count(*) from deardaily_private.story_likes l
      where l.story_id = story and not exists (
        select 1 from deardaily_private.comment_blocks b
        where (b.blocker_id = writer and b.blocked_id = l.reader_id)
           or (b.blocker_id = l.reader_id and b.blocked_id = writer)
      )
    ));
  end if;
  if enabled then
    insert into deardaily_private.story_likes(story_id, reader_id)
      values(story, viewer) on conflict do nothing;
  elsif enabled is false then
    delete from deardaily_private.story_likes where story_id = story and reader_id = viewer;
  end if;
  return jsonb_build_object('liked', exists (
    select 1 from deardaily_private.story_likes where story_id = story and reader_id = viewer
  ));
end;
$$;

create function deardaily_private.followed_handles()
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

create function public.dd_writer_follow(handle text, enabled boolean default null)
returns boolean language sql security invoker set search_path = '' as $$
  select deardaily_private.writer_follow(handle, enabled);
$$;
create function public.dd_story_like(story uuid, enabled boolean default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select deardaily_private.story_like(story, enabled);
$$;

revoke all on function deardaily_private.writer_follow(text,boolean),
  deardaily_private.story_like(uuid,boolean), deardaily_private.followed_handles(),
  public.dd_writer_follow(text,boolean), public.dd_story_like(uuid,boolean)
  from public, anon, authenticated;
grant execute on function deardaily_private.writer_follow(text,boolean),
  deardaily_private.story_like(uuid,boolean), deardaily_private.followed_handles(),
  public.dd_writer_follow(text,boolean), public.dd_story_like(uuid,boolean)
  to authenticated;

-- Use the current public byline, never the private owner, to select stories.
-- Keep the same column grants and RLS as the public feed, before pagination.
create view public.following_stories with (security_invoker = true) as
  select s.id, s.title, s.body, s.published_at, s.public_username, s.public_category,
         s.public_tags, s.public_mood, s.writing_document, s.page_icon, s.cover_preset,
         s.music, s.voice_notes
  from public.public_stories s
  where s.public_username is not null
    and s.public_username in (select deardaily_private.followed_handles());
revoke all on public.following_stories from public, anon, authenticated;
grant select on public.following_stories to authenticated;
