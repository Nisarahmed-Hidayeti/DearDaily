begin;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id) values
  ('99000000-0000-4000-8000-000000000001'),
  ('99000000-0000-4000-8000-000000000002');

-- Report comparable observed timings from this isolated synthetic fixture.
create function pg_temp.measure_page(samples integer)
returns text language plpgsql as $$
declare
  start_time timestamptz;
  result jsonb;
  cursor_row jsonb;
  deep_page integer := (samples - 1) / 24;
  offset_ms numeric := 0;
  seek_ms numeric := 0;
  totals_ms numeric := 0;
begin
  cursor_row := public.private_journal_page('',null,null,'newest',deep_page - 1)->23;
  for i in 1..5 loop
    start_time := clock_timestamp();
    perform public.private_journal_page('',null,null,'newest',deep_page);
    offset_ms := offset_ms + extract(epoch from clock_timestamp() - start_time) * 1000;
    start_time := clock_timestamp();
    result := public.private_journal_page_after('',null,null,'newest',
      (cursor_row->>'id')::uuid,cursor_row->>'title',(cursor_row->>'entry_date')::date,null);
    seek_ms := seek_ms + extract(epoch from clock_timestamp() - start_time) * 1000;
    start_time := clock_timestamp();
    perform public.private_journal_overview(current_date-83,current_date);
    totals_ms := totals_ms + extract(epoch from clock_timestamp() - start_time) * 1000;
  end loop;
  return format('BENCH journal rows=%s deep_page=%s offset_ms=%s cursor_ms=%s overview_ms=%s page_json_bytes=%s',
    samples, deep_page + 1, round(offset_ms / 5, 2), round(seek_ms / 5, 2),
    round(totals_ms / 5, 2), octet_length(result::text));
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),0,'empty journal');

insert into public.journal_entries(id,title,body,entry_date,status)
select gen_random_uuid(), lpad(n::text,5,'0'), repeat('synthetic ', 40), current_date - n, 'draft'
from generate_series(1,24) as n;
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),24,'exact page has no extra row');
insert into public.journal_entries(id,title,body,entry_date,status)
select gen_random_uuid(), lpad(n::text,5,'0'), repeat('synthetic ', 40), current_date - n, 'draft'
from generate_series(25,100) as n;
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),25,'100 entries returns one page plus lookahead');
select diag(pg_temp.measure_page(100));
insert into public.journal_entries(id,title,body,entry_date,status)
select gen_random_uuid(), lpad(n::text,5,'0'), repeat('synthetic ', 40), current_date - n, 'draft'
from generate_series(101,1000) as n;
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),25,'1000 entries returns bounded page');
select diag(pg_temp.measure_page(1000));
insert into public.journal_entries(id,title,body,entry_date,status)
select gen_random_uuid(), lpad(n::text,5,'0'), repeat('synthetic ', 40), current_date - n, 'draft'
from generate_series(1001,10000) as n;
-- The migration makes mood optional and removes the historical Calm default;
-- this filtering assertion needs an explicitly categorized fixture.
update public.journal_entries set mood='Calm' where title='10000';
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),25,'10000 entries returns bounded page');
select diag(pg_temp.measure_page(10000));
select is(public.private_journal_page('',null,null,'newest',1)->0->>'title','00025','second page skips only displayed rows');
select is(public.private_journal_page('',null,null,'oldest',0)->0->>'title','10000','oldest ordering');
select is(public.private_journal_page('10000','Calm',current_date-10000,'title',0)->0->>'title','10000','filters match outside first page');
select is(length(public.private_journal_page('',null,null,'newest',0)->0->>'body'),150,'body preview is truncated');
select is((public.private_journal_overview(current_date-83,current_date)->>'words')::int,400000,'overview counts all words');
select is((public.private_journal_overview(current_date-83,current_date)->>'total')::int,10000,'overview counts all entries');
select is(jsonb_array_length(public.private_journal_page_after('',null,null,'newest',null,null,null,null)),25,'cursor first page remains bounded');
create temporary table seek_boundary as
select public.private_journal_page_after('',null,null,'newest',null,null,null,null)->23 as snapshot;
insert into public.journal_entries(id,title,body,entry_date) values(gen_random_uuid(),'Newer entry','Synthetic','2099-01-01');
delete from public.journal_entries where id=(select (snapshot->>'id')::uuid from seek_boundary);
select is(public.private_journal_page_after('',null,null,'newest',
  (snapshot->>'id')::uuid,snapshot->>'title',(snapshot->>'entry_date')::date,null)->0->>'title',
  '00025','insert before page boundary and delete boundary do not shift the cursor')
from seek_boundary;
select is(public.private_journal_page_after('',null,null,'title',null,null,null,null)->0->>'title','00001','cursor supports title ordering');
create temporary table shuffled_page as
select public.private_journal_page_after('',null,null,'random:seed-one',null,null,null,null) as items;
select is(items, public.private_journal_page_after('',null,null,'random:seed-one',null,null,null,null),
  'the same random seed gives the same order') from shuffled_page;
select isnt(items, public.private_journal_page_after('',null,null,'random:seed-two',null,null,null,null),
  'a new seed reshuffles the journal') from shuffled_page;
select is(public.private_journal_page_after('',null,null,'random:seed-one',
  (items->23->>'id')::uuid,items->23->>'title',(items->23->>'entry_date')::date,null)->0->>'id',
  items->24->>'id','random cursor begins with the previous lookahead') from shuffled_page;
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),0,'second account sees no summaries');
select is((public.private_journal_overview(current_date-83,current_date)->>'total')::int,0,'second account sees no counts');
select ok(not has_function_privilege('anon','public.private_journal_page(text,text,date,text,integer)','execute'),'anonymous page RPC denied');
select ok(not has_function_privilege('anon','public.private_journal_overview(date,date)','execute'),'anonymous overview RPC denied');
select is(jsonb_array_length(public.private_journal_page_after('',null,null,'newest',null,null,null,null)),0,'cursor query respects account isolation');
select is(jsonb_array_length(public.private_journal_page_after('',null,null,'random:seed-one',null,null,null,null)),0,'random cursor respects account isolation');
select ok(not has_function_privilege('anon','public.private_journal_page_after(text,text,date,text,uuid,text,date,timestamptz)','execute'),'anonymous cursor RPC denied');
select * from finish();
rollback;
