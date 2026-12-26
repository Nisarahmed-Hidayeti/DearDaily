begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
insert into auth.users(id) values
  ('a7000000-0000-4000-8000-000000000001');
insert into public.journal_entries(id,user_id,title,body,entry_date,updated_at)
select ('a7000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
  'a7000000-0000-4000-8000-000000000001',
  'Same day ' || n, 'Synthetic entry', date '2099-01-01',
  timestamptz '2099-01-01 00:00:00+00' + n * interval '1 minute'
from generate_series(1,30) as n;
insert into public.private_journal_pins(entry_id,user_id,pinned_at)
select ('a7000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
  'a7000000-0000-4000-8000-000000000001',
  timestamptz '2099-01-02 00:00:00+00' + n * interval '1 minute'
from generate_series(1,7) as n;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
create temporary table cursor_first as
select public.private_journal_page_after_v3('',null,null,'newest',null,null,null,null,null) as rows;
select is((select rows->0->>'id' from cursor_first),
  'a7000000-0000-4000-8000-000000000007','newest pin remains first');
select is((select rows->6->>'id' from cursor_first),
  'a7000000-0000-4000-8000-000000000001','pin ordering is stable across tied dates');
select is((select rows->7->>'id' from cursor_first),
  'a7000000-0000-4000-8000-000000000030','same-date unpinned order uses updated_at');
create temporary table cursor_second as
select public.private_journal_page_after_v3(
  '',null,null,'newest',
  (rows->23->>'id')::uuid, rows->23->>'title',
  (rows->23->>'entry_date')::date, (rows->23->>'updated_at')::timestamptz,
  (rows->23->>'pinned_at')::timestamptz
) as rows from cursor_first;
select is((select rows->0->>'id' from cursor_second),
  'a7000000-0000-4000-8000-000000000013','timestamp cursor resumes at the next same-date row');
select is((select jsonb_array_length(rows) from cursor_second),6,'second page contains the remaining six rows');
select is((select count(distinct page.item->>'id')::int from (
  select item from cursor_first,
    lateral jsonb_array_elements(rows) with ordinality as row(item,position)
    where position <= 24
  union all
  select item from cursor_second,
    lateral jsonb_array_elements(rows) as row(item)
) page),30,'two pages contain each row once');
select ok(not has_function_privilege('anon',
  'public.private_journal_page_after_v3(text,text,date,text,uuid,text,date,timestamptz,timestamptz)',
  'execute'),'anonymous cursor access is denied');
select * from finish();
rollback;
