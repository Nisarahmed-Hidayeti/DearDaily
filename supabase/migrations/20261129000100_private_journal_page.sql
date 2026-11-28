-- Invoker permissions and the source table's RLS remain in force.
create index journal_entries_owner_date_id
  on public.journal_entries (user_id, entry_date desc, id desc);
create index journal_entries_owner_title_id
  on public.journal_entries (user_id, title, id);

create function public.private_journal_page(
  search_text text, mood_filter text, date_filter date, ordering text, page_number integer
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with page as (
    select id, title, left(body, 150) as body, mood, status, entry_date,
      page_icon, cover_preset, writing_document->'page' as cover,
      writing_document->>'icon' as icon
    from public.journal_entries
    where user_id = (select auth.uid())
      and (mood_filter is null or mood = mood_filter)
      and (date_filter is null or entry_date = date_filter)
      and (coalesce(search_text, '') = '' or strpos(
        lower(concat_ws(' ', title, body, array_to_string(tags, ' '))),
        lower(left(search_text, 200))
      ) > 0)
    order by
      case when ordering = 'title' then title end asc,
      case when ordering = 'oldest' then entry_date end asc,
      case when ordering is distinct from 'oldest' and ordering is distinct from 'title' then entry_date end desc,
      case when ordering in ('oldest', 'title') then id end asc,
      id desc
    limit 25 offset (greatest(0, least(coalesce(page_number, 0), 10000))::bigint * 24)
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by
    case when ordering = 'title' then title end asc,
    case when ordering = 'oldest' then entry_date end asc,
    case when ordering is distinct from 'oldest' and ordering is distinct from 'title' then entry_date end desc,
    case when ordering in ('oldest', 'title') then id end asc,
    id desc
  ), '[]'::jsonb) from page;
$$;

create function public.private_journal_overview(activity_start date, activity_end date)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'total', count(*),
    'words', coalesce(sum(case when body ~ '^[[:space:]]*$' then 0
      else cardinality(regexp_split_to_array(
        regexp_replace(body, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '[[:space:]]+'
      )) end), 0),
    'activity', (
      select coalesce(jsonb_object_agg(entry_date::text, entries), '{}'::jsonb)
      from (
        select entry_date, count(*) as entries
        from public.journal_entries
        where user_id = (select auth.uid()) and status = 'saved'
          and entry_date between greatest(activity_start, activity_end - 83) and activity_end
        group by entry_date
      ) as days
    )
  )
  from public.journal_entries
  where user_id = (select auth.uid());
$$;

revoke all on function public.private_journal_page(text,text,date,text,integer) from public, anon;
revoke all on function public.private_journal_overview(date,date) from public, anon;
grant execute on function public.private_journal_page(text,text,date,text,integer) to authenticated;
grant execute on function public.private_journal_overview(date,date) to authenticated;
