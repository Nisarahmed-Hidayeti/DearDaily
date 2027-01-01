-- Public profile identity is visible for every account. Story publication and
-- story attribution remain separate choices made by the author.
alter table public.public_profiles
  alter column visible set default true;

update public.public_profiles
set visible = true
where visible is false;

alter table public.public_profiles
  add constraint public_profiles_always_visible check (visible is true);
