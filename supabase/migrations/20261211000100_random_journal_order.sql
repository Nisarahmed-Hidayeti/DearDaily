-- Use one seed for all cursors in a visit while keeping pinned pages first.
create or replace function public.private_journal_page_after(
  search_text text, mood_filter text, date_filter date, ordering text,
  after_id uuid, after_title text, after_date date, after_pin timestamptz
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with page as (
    select e.id, title, left(body, 150) as body, mood, status, entry_date,
      page_icon, cover_preset, writing_document->'page' as cover,
      writing_document->>'icon' as icon, p.pinned_at
    from public.journal_entries e
    left join public.private_journal_pins p on p.entry_id = e.id
    where e.user_id = (select auth.uid())
      and (mood_filter is null or mood = mood_filter)
      and (date_filter is null or entry_date = date_filter)
      and (coalesce(search_text, '') = '' or strpos(
        lower(concat_ws(' ', title, body, array_to_string(tags, ' '))),
        lower(left(search_text, 200))
      ) > 0)
      and (
        after_id is null
        or (after_pin is not null and (p.pinned_at is null or p.pinned_at < after_pin))
        or (
          p.pinned_at is not distinct from after_pin
          and case
            when ordering like 'random:%' then
              (md5(ordering || e.id::text), e.id) < (md5(ordering || after_id::text), after_id)
            when ordering = 'title' then (title, e.id) > (after_title, after_id)
            when ordering = 'oldest' then (entry_date, e.id) > (after_date, after_id)
            else (entry_date, e.id) < (after_date, after_id)
          end
        )
      )
    order by
      p.pinned_at desc nulls last,
      case when ordering like 'random:%' then md5(ordering || e.id::text) end desc,
      case when ordering = 'title' then title end asc,
      case when ordering = 'oldest' then entry_date end asc,
      case when ordering is distinct from 'oldest' and ordering is distinct from 'title' and coalesce(ordering, '') not like 'random:%' then entry_date end desc,
      case when ordering in ('oldest', 'title') then e.id end asc,
      e.id desc
    limit 25
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by
    pinned_at desc nulls last,
    case when ordering like 'random:%' then md5(ordering || id::text) end desc,
    case when ordering = 'title' then title end asc,
    case when ordering = 'oldest' then entry_date end asc,
    case when ordering is distinct from 'oldest' and ordering is distinct from 'title' and coalesce(ordering, '') not like 'random:%' then entry_date end desc,
    case when ordering in ('oldest', 'title') then id end asc,
    id desc
  ), '[]'::jsonb) from page;
$$;
