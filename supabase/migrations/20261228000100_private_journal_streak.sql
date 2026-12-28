-- Compute a private writing streak across all saved entry dates.
-- The UI supplies its local calendar day so timezone differences at midnight do not shift the streak.
create index if not exists journal_entries_saved_streak_idx
  on public.journal_entries (user_id, entry_date)
  where status = 'saved';

create function public.private_journal_streak(p_today date)
returns integer
language sql stable security invoker set search_path = ''
as $$
  with days as (
    select distinct entry_date
    from public.journal_entries
    where user_id = (select auth.uid())
      and status = 'saved'
      and entry_date <= coalesce(p_today, current_date)
  ),
  streak_end as (
    select case
      when exists (
        select 1 from days
        where entry_date = coalesce(p_today, current_date)
      ) then coalesce(p_today, current_date)
      else coalesce(p_today, current_date) - 1
    end as entry_date
  ),
  ranked as (
    select
      days.entry_date,
      days.entry_date - row_number() over (order by days.entry_date)::integer as group_id
    from days
    where days.entry_date <= (select entry_date from streak_end)
  ),
  current_group as (
    select group_id
    from ranked
    where entry_date = (select entry_date from streak_end)
  )
  select count(*)::integer
  from ranked
  where group_id = (select group_id from current_group);
$$;

revoke all on function public.private_journal_streak(date) from public, anon;
grant execute on function public.private_journal_streak(date) to authenticated;
