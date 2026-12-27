begin;
-- A signup-time marker distinguishes new Auth accounts from older accounts
-- that have never created a public profile. Existing users are not backfilled.
create table deardaily_private.new_account_sharing_defaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  defaults_version smallint not null default 1 check (defaults_version = 1),
  share_avatar_default boolean not null default true,
  share_banner_default boolean not null default true,
  share_streak_default boolean not null default true,
  share_calendar_default boolean not null default true,
  created_at timestamptz not null default now()
);
alter table deardaily_private.new_account_sharing_defaults enable row level security;
alter table deardaily_private.new_account_sharing_defaults force row level security;
revoke all on deardaily_private.new_account_sharing_defaults
  from public, anon, authenticated;

create function deardaily_private.seed_new_account_sharing_defaults()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into deardaily_private.new_account_sharing_defaults(user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function deardaily_private.seed_new_account_sharing_defaults()
  from public, anon, authenticated;
create trigger deardaily_seed_new_account_sharing_defaults
  after insert on auth.users
  for each row execute function deardaily_private.seed_new_account_sharing_defaults();

create function public.my_new_account_sharing_defaults()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from deardaily_private.new_account_sharing_defaults d
    where d.user_id = auth.uid() and d.defaults_version = 1
  );
$$;
revoke all on function public.my_new_account_sharing_defaults()
  from public, anon, authenticated;
grant execute on function public.my_new_account_sharing_defaults()
  to authenticated;

create function public.my_new_account_photo_defaults()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', exists (
      select 1 from deardaily_private.new_account_sharing_defaults d
      where d.user_id = auth.uid()
    ),
    'avatar', coalesce((
      select d.share_avatar_default
      from deardaily_private.new_account_sharing_defaults d
      where d.user_id = auth.uid()
    ), false),
    'banner', coalesce((
      select d.share_banner_default
      from deardaily_private.new_account_sharing_defaults d
      where d.user_id = auth.uid()
    ), false)
  );
$$;
revoke all on function public.my_new_account_photo_defaults()
  from public, anon, authenticated;
grant execute on function public.my_new_account_photo_defaults()
  to authenticated;

create function public.set_my_new_account_photo_defaults(
  show_avatar boolean,
  show_banner boolean
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare changed integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  update deardaily_private.new_account_sharing_defaults d
  set share_avatar_default = show_avatar,
      share_banner_default = show_banner
  where d.user_id = auth.uid()
    and show_avatar is not null
    and show_banner is not null;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.set_my_new_account_photo_defaults(boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.set_my_new_account_photo_defaults(boolean, boolean)
  to authenticated;

create function public.my_new_account_writing_defaults()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', exists (
      select 1 from deardaily_private.new_account_sharing_defaults d
      where d.user_id = auth.uid()
    ),
    'streak', coalesce((
      select d.share_streak_default
      from deardaily_private.new_account_sharing_defaults d
      where d.user_id = auth.uid()
    ), false),
    'calendar', coalesce((
      select d.share_calendar_default
      from deardaily_private.new_account_sharing_defaults d
      where d.user_id = auth.uid()
    ), false)
  );
$$;
revoke all on function public.my_new_account_writing_defaults()
  from public, anon, authenticated;
grant execute on function public.my_new_account_writing_defaults()
  to authenticated;

create function public.set_my_new_account_writing_defaults(
  show_streak boolean,
  show_calendar boolean
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare changed integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  update deardaily_private.new_account_sharing_defaults d
  set share_streak_default = show_streak,
      share_calendar_default = show_calendar
  where d.user_id = auth.uid()
    and show_streak is not null
    and show_calendar is not null;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.set_my_new_account_writing_defaults(boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.set_my_new_account_writing_defaults(boolean, boolean)
  to authenticated;

-- New-account photo defaults are an additional gate. Legacy accounts have no
-- marker, so their existing consent remains exactly as recorded by image copies.
create or replace function public.public_profile_images(handle text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'avatar', case when coalesce(d.share_avatar_default, true)
      then s.avatar_copy else null end,
    'banner', case when coalesce(d.share_banner_default, true)
      then s.banner_copy else null end,
    'banner_position', case when s.banner_copy is null
      or not coalesce(d.share_banner_default, true)
      then 50 else s.banner_position end
  )
  from public.profile_image_settings s
  join public.public_profiles p on p.user_id = s.user_id
  left join deardaily_private.new_account_sharing_defaults d
    on d.user_id = s.user_id
  where p.username = handle and p.visible;
$$;

create or replace function public.public_profile_image_record(media uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select c.object_key
  from public.profile_image_copies c
  join public.profile_image_settings s on s.user_id = c.user_id
  join public.public_profiles p on p.user_id = c.user_id
  left join deardaily_private.new_account_sharing_defaults d
    on d.user_id = c.user_id
  where c.id = media
    and p.visible
    and (
      (s.avatar_copy = c.id and coalesce(d.share_avatar_default, true))
      or (s.banner_copy = c.id and coalesce(d.share_banner_default, true))
    );
$$;
commit;
