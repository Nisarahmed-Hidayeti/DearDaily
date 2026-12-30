begin;

-- A difference of two calendar dates is one blank day. Treat today as
-- the initial boundary even if the writer has not saved anything yet.
create function deardaily_private.writing_streak(owner_id uuid, as_of date)
returns integer language sql stable security invoker set search_path = ''
as $$
  with days as (
    select distinct entry_date from public.journal_entries
    where user_id = owner_id and status = 'saved' and entry_date <= as_of
  ), gaps as (
    select entry_date,
      lag(entry_date, 1, as_of) over (order by entry_date desc) - entry_date as distance
    from days
  )
  select count(*)::integer from gaps
  where entry_date > coalesce(
    (select max(entry_date) from gaps where distance > 2), '-infinity'::date
  );
$$;
revoke all on function deardaily_private.writing_streak(uuid,date) from public,anon;
grant execute on function deardaily_private.writing_streak(uuid,date) to authenticated;

create or replace function public.private_journal_streak(p_today date)
returns integer language sql stable security invoker set search_path = ''
as $$
  select deardaily_private.writing_streak(auth.uid(),coalesce(p_today,current_date));
$$;
revoke all on function public.private_journal_streak(date) from public,anon;
grant execute on function public.private_journal_streak(date) to authenticated;

-- Preserve the existing calendar, sharing choices and MFA wrappers.
create or replace function deardaily_private.shared_activity(owner_id uuid,share_streak boolean,share_calendar boolean,zone text) returns jsonb
language plpgsql stable set search_path='' as $$
declare today date; first_day date; streak integer; calendar jsonb;
begin
 today=(current_timestamp at time zone zone)::date;
 if share_calendar then
  first_day=today-(extract(isodow from today)::int-1)-77;
  select jsonb_build_object('start',first_day::text,'days',coalesce(jsonb_agg(d.entry_date::text order by d.entry_date),'[]'::jsonb)) into calendar from (
   select distinct entry_date from public.journal_entries where user_id=owner_id and status='saved' and entry_date between first_day and today
  ) d;
 end if;
 if share_streak then
  streak=least(36500,deardaily_private.writing_streak(owner_id,today));
 end if;
 return jsonb_build_object('public_streak',streak,'public_rhythm',calendar);
end;$$;
revoke all on function deardaily_private.shared_activity(uuid,boolean,boolean,text) from public,anon,authenticated;

create or replace function public.set_public_streak_before_mfa(enabled boolean,today date default current_date) returns integer language plpgsql security definer set search_path='' as $$
declare streak integer;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if enabled is null or today is null or today<current_date-1 or today>current_date+1 then raise exception 'Invalid streak choice' using errcode='22023'; end if;
 perform 1 from public.public_profiles where user_id=auth.uid() for update;
 if not found then raise exception 'Save your profile first' using errcode='22023'; end if;
 if enabled then
  streak=least(36500,public.private_journal_streak(today));
 end if;
 update public.public_profiles set public_streak=streak where user_id=auth.uid();
 return streak;
end; $$;
revoke all on function public.set_public_streak_before_mfa(boolean,date) from public,anon,authenticated;

commit;
