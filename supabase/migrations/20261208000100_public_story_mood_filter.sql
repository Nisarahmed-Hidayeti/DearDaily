-- Publish mood only when the author opts in on the explicit publish screen.
alter table public.public_stories
  add column public_mood text null
  check (public_mood is null or public_mood in (
    'Calm','Happy','Reflective','Low','Grateful','Hopeful','Excited','Proud',
    'Energized','Content','Tired','Anxious','Overwhelmed','Lonely','Frustrated','Mixed'
  ));

grant select(public_mood) on public.public_stories to anon, authenticated;
grant insert(public_mood), update(public_mood) on public.public_stories to authenticated;
