-- Preserve explicit public attribution intent while a profile is hidden or removed.
-- This stores identifiers and the previously approved handle only, never story text.
create table deardaily_private.public_story_attribution_intent (
  story_id uuid primary key references public.public_stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  recorded_at timestamptz not null default now()
);
create index public_story_attribution_owner
  on deardaily_private.public_story_attribution_intent(user_id, username);
alter table deardaily_private.public_story_attribution_intent enable row level security;
alter table deardaily_private.public_story_attribution_intent force row level security;
revoke all on deardaily_private.public_story_attribution_intent from public, anon, authenticated;

create function public.track_public_story_attribution() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.public_username is not null then
    insert into deardaily_private.public_story_attribution_intent(story_id,user_id,username)
    values(new.id,new.user_id,new.public_username)
    on conflict(story_id) do update set
      user_id=excluded.user_id, username=excluded.username, recorded_at=now();
  elsif current_setting('deardaily.preserve_story_attribution_user',true)
        is distinct from new.user_id::text then
    delete from deardaily_private.public_story_attribution_intent
    where story_id=new.id and user_id=new.user_id;
  end if;
  return new;
end; $$;
revoke all on function public.track_public_story_attribution() from public,anon,authenticated;
create trigger track_public_story_attribution_insert
  after insert on public.public_stories
  for each row execute function public.track_public_story_attribution();
create trigger track_public_story_attribution_update
  after update of public_username on public.public_stories
  for each row execute function public.track_public_story_attribution();

create or replace function public.detach_public_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous_detach_user text;
begin
  if tg_op='UPDATE' and new.username is distinct from old.username then
    -- A changed handle is a new public identity. Require the owner to opt in again.
    delete from deardaily_private.public_story_attribution_intent
    where user_id=old.user_id;
    previous_detach_user:=current_setting('deardaily.preserve_story_attribution_user',true);
    perform set_config('deardaily.preserve_story_attribution_user',old.user_id::text,true);
    update public.public_stories set public_username=null
      where user_id=old.user_id and public_username is not null;
    perform set_config('deardaily.preserve_story_attribution_user',coalesce(previous_detach_user,''),true);
    return new;
  end if;
  if tg_op='DELETE' or (tg_op='UPDATE' and not new.visible) then
    insert into deardaily_private.public_story_attribution_intent(story_id,user_id,username)
    select id,user_id,public_username from public.public_stories
      where user_id=old.user_id and public_username=old.username
    on conflict(story_id) do update set
      user_id=excluded.user_id, username=excluded.username, recorded_at=now();
    previous_detach_user:=current_setting('deardaily.preserve_story_attribution_user',true);
    perform set_config('deardaily.preserve_story_attribution_user',old.user_id::text,true);
    update public.public_stories set public_username=null
      where user_id=old.user_id and public_username is not null;
    perform set_config('deardaily.preserve_story_attribution_user',coalesce(previous_detach_user,''),true);
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
revoke all on function public.detach_public_identity() from public,anon,authenticated;

create function public.restore_public_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.visible then
    update public.public_stories s set public_username=i.username
    from deardaily_private.public_story_attribution_intent i
    where i.story_id=s.id and i.user_id=new.user_id and i.username=new.username
      and s.user_id=new.user_id and s.public_username is null;
  end if;
  return new;
end; $$;
revoke all on function public.restore_public_identity() from public,anon,authenticated;
create trigger restore_public_identity_after_insert
  after insert on public.public_profiles
  for each row execute function public.restore_public_identity();
create trigger restore_public_identity_after_update
  after update of visible on public.public_profiles
  for each row when (new.visible and not old.visible)
  execute function public.restore_public_identity();

-- Legacy stories whose byline was already erased cannot be safely inferred.
-- This owner-confirmed action restores only the selected public story.
create function public.restore_my_public_story_byline(story uuid) returns text
language plpgsql security definer set search_path='' as $$
declare current_username text; restored_username text;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode='42501';
  end if;
  select username into current_username from public.public_profiles
    where user_id=auth.uid() and visible;
  if current_username is null then
    raise exception 'Enable your public profile before restoring a byline' using errcode='42501';
  end if;
  update public.public_stories set public_username=current_username
    where id=story and user_id=auth.uid() and public_username is null
    returning public_username into restored_username;
  if restored_username is null then
    raise exception 'Story unavailable for byline restoration' using errcode='22023';
  end if;
  return restored_username;
end; $$;
revoke all on function public.restore_my_public_story_byline(uuid) from public,anon,authenticated;
grant execute on function public.restore_my_public_story_byline(uuid) to authenticated;

-- Legacy stories may already have lost their former byline before this
-- migration existed. Restore all of the owner's anonymous public copies only
-- after an explicit owner action in Published Stories.
create function public.restore_my_anonymous_story_bylines() returns jsonb
language plpgsql security definer set search_path='' as $$
declare current_username text; restored_count integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode='42501';
  end if;
  select username into current_username from public.public_profiles
    where user_id=auth.uid() and visible for share;
  if current_username is null then
    raise exception 'Enable your public profile before restoring bylines' using errcode='42501';
  end if;
  update public.public_stories set public_username=current_username
    where user_id=auth.uid() and public_username is null;
  get diagnostics restored_count = row_count;
  return jsonb_build_object('username',current_username,'restored',restored_count);
end; $$;
revoke all on function public.restore_my_anonymous_story_bylines() from public,anon,authenticated;
grant execute on function public.restore_my_anonymous_story_bylines() to authenticated;
