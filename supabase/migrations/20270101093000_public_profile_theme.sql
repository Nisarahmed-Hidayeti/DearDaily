-- Keep the public API function invoker-scoped. A private helper returns only
-- the selected theme for a currently visible profile.
create function deardaily_private.public_profile_theme(profile_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select settings.theme_id
  from public.public_profiles profile
  join public.user_settings settings on settings.user_id = profile.user_id
  where profile.username = profile_username
    and profile.visible
  limit 1;
$$;

revoke all on function deardaily_private.public_profile_theme(text)
  from public, anon, authenticated;
grant execute on function deardaily_private.public_profile_theme(text)
  to anon, authenticated;

create function public.public_profile_theme(profile_username text)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select deardaily_private.public_profile_theme(profile_username);
$$;

revoke all on function public.public_profile_theme(text)
  from public, anon, authenticated;
grant execute on function public.public_profile_theme(text)
  to anon, authenticated;
