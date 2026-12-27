-- Keep the legacy cursor RPC available for cached clients. New clients use a
-- timestamp-aware cursor so same-day entries retain their visible order.
create index journal_entries_owner_date_updated_id
  on public.journal_entries(user_id, entry_date desc, updated_at desc, id desc);

create function public.private_journal_page_after_v3(
  search_text text,
  mood_filter text,
  date_filter date,
  ordering text,
  after_id uuid,
  after_title text,
  after_date date,
  after_updated_at timestamptz,
  after_pin timestamptz
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with page as (
    select e.id, e.title, left(e.body, 150) as body, e.mood, e.status,
      e.entry_date, e.updated_at, e.page_icon, e.cover_preset,
      e.writing_document->'page' as cover,
      e.writing_document->>'icon' as icon, p.pinned_at
    from public.journal_entries e
    left join public.private_journal_pins p on p.entry_id = e.id
    where e.user_id = (select auth.uid())
      and (mood_filter is null or e.mood = mood_filter)
      and (date_filter is null or e.entry_date = date_filter)
      and (coalesce(search_text, '') = '' or strpos(
        lower(concat_ws(' ', e.title, e.body, array_to_string(e.tags, ' '))),
        lower(left(search_text, 200))
      ) > 0)
      and (
        after_id is null
        or (after_pin is not null and (p.pinned_at is null or p.pinned_at < after_pin))
        or (
          p.pinned_at is not distinct from after_pin
          and case
            when coalesce(ordering, '') like 'random:%' then
              (md5(ordering || e.id::text), e.id) <
              (md5(ordering || after_id::text), after_id)
            when ordering = 'title' then (e.title, e.id) > (after_title, after_id)
            when ordering = 'oldest' then
              (e.entry_date, e.updated_at, e.id) > (after_date, after_updated_at, after_id)
            else (e.entry_date, e.updated_at, e.id) < (after_date, after_updated_at, after_id)
          end
        )
      )
    order by
      p.pinned_at desc nulls last,
      case when coalesce(ordering, '') like 'random:%' then md5(ordering || e.id::text) end desc,
      case when ordering = 'title' then e.title end asc,
      case when ordering = 'oldest' then e.entry_date end asc,
      case when ordering = 'oldest' then e.updated_at end asc,
      case when ordering is distinct from 'oldest' and ordering is distinct from 'title'
        and coalesce(ordering, '') not like 'random:%' then e.entry_date end desc,
      case when ordering is distinct from 'oldest' and ordering is distinct from 'title'
        and coalesce(ordering, '') not like 'random:%' then e.updated_at end desc,
      case when ordering in ('oldest', 'title') then e.id end asc,
      e.id desc
    limit 25
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by
    pinned_at desc nulls last,
    case when coalesce(ordering, '') like 'random:%' then md5(ordering || id::text) end desc,
    case when ordering = 'title' then title end asc,
    case when ordering = 'oldest' then entry_date end asc,
    case when ordering = 'oldest' then updated_at end asc,
    case when ordering is distinct from 'oldest' and ordering is distinct from 'title'
      and coalesce(ordering, '') not like 'random:%' then entry_date end desc,
    case when ordering is distinct from 'oldest' and ordering is distinct from 'title'
      and coalesce(ordering, '') not like 'random:%' then updated_at end desc,
    case when ordering in ('oldest', 'title') then id end asc,
    id desc
  ), '[]'::jsonb) from page;
$$;
revoke all on function public.private_journal_page_after_v3(
  text, text, date, text, uuid, text, date, timestamptz, timestamptz
) from public, anon;
grant execute on function public.private_journal_page_after_v3(
  text, text, date, text, uuid, text, date, timestamptz, timestamptz
) to authenticated;
