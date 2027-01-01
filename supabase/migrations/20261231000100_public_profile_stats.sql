-- Aggregate only deliberately published snapshots that currently carry the
-- visible profile's byline. Private journal entries are never consulted.
create function public.public_profile_stats(profile_username text)
returns table (story_count bigint, word_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(s.id)::bigint,
    coalesce(
      sum(
        case
          when pg_catalog.btrim(s.body) = '' then 0
          else pg_catalog.cardinality(
            pg_catalog.regexp_split_to_array(pg_catalog.btrim(s.body), '\s+')
          )
        end
      ),
      0
    )::bigint
  from public.public_profiles p
  left join public.public_stories s on s.public_username = p.username
  where p.username = profile_username and p.visible
  group by p.username;
$$;

revoke all on function public.public_profile_stats(text) from public;
grant execute on function public.public_profile_stats(text) to anon, authenticated;
