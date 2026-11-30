-- Journal RLS constrains the ownership join; result fields are already public.
create function public.search_owned_publications(query_text text)
returns table (id uuid, title text)
language sql stable security invoker set search_path = ''
as $$
  select s.id,s.title
  from public.journal_entries e
  join public.public_stories s on s.id = e.id
  where e.user_id = (select auth.uid())
    and char_length(btrim(query_text)) >= 2
    and strpos(lower(s.title), lower(left(btrim(query_text), 100))) > 0
  order by s.published_at desc, s.id desc
  limit 6;
$$;
revoke all on function public.search_owned_publications(text) from public, anon;
grant execute on function public.search_owned_publications(text) to authenticated;

create function public.search_public_directory(query_text text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with term as (select lower(left(btrim(query_text), 100)) as value),
  stories as (
    select s.id, s.title, s.published_at
    from public.public_stories s, term
    where char_length(term.value) >= 2 and strpos(lower(s.title), term.value) > 0
    order by s.published_at desc, s.id desc
    limit 6
  ),
  profiles as (
    select p.username, p.display_name
    from public.public_profiles p, term
    where p.visible and char_length(term.value) >= 2
      and (strpos(lower(p.username), term.value) > 0 or strpos(lower(p.display_name), term.value) > 0)
    order by p.username
    limit 6
  )
  select jsonb_build_object(
    'stories', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title) order by published_at desc,id desc),'[]') from stories),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(profiles) order by username),'[]') from profiles)
  );
$$;
revoke all on function public.search_public_directory(text) from public;
grant execute on function public.search_public_directory(text) to anon, authenticated;
