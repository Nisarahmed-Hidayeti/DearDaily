-- Count existing private entries regardless of their historic editor status.
-- Only replace the read function. Do not rewrite entries or their versions.
create or replace function public.private_journal_overview(activity_start date, activity_end date)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'total', count(*),
    'words', coalesce(sum(w.words), 0),
    'activity', (
      select coalesce(jsonb_object_agg(entry_date::text, entries), '{}'::jsonb)
      from (
        select entry_date, count(*) as entries
        from public.journal_entries
        where user_id = (select auth.uid())
          and entry_date between greatest(activity_start, activity_end - 83) and activity_end
        group by entry_date
      ) as days
    )
  )
  from public.journal_entries e
  left join public.journal_word_counts w on w.entry_id = e.id
  where e.user_id = (select auth.uid());
$$;
