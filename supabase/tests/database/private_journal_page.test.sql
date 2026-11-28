begin;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id) values
  ('99000000-0000-4000-8000-000000000001'),
  ('99000000-0000-4000-8000-000000000002');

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
insert into public.journal_entries(id,title,body,entry_date,status)
select gen_random_uuid(), lpad(n::text,5,'0'), repeat('synthetic ', 40), current_date - n, 'draft'
from generate_series(101,1000) as n;
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),25,'1000 entries returns bounded page');
insert into public.journal_entries(id,title,body,entry_date,status)
select gen_random_uuid(), lpad(n::text,5,'0'), repeat('synthetic ', 40), current_date - n, 'draft'
from generate_series(1001,10000) as n;
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),25,'10000 entries returns bounded page');
select is(public.private_journal_page('',null,null,'newest',1)->0->>'title','00025','second page skips only displayed rows');
select is(public.private_journal_page('',null,null,'oldest',0)->0->>'title','10000','oldest ordering');
select is(public.private_journal_page('10000','Calm',current_date-10000,'title',0)->0->>'title','10000','filters match outside first page');
select is(length(public.private_journal_page('',null,null,'newest',0)->0->>'body'),150,'body preview is truncated');
select is((public.private_journal_overview(current_date-83,current_date)->>'words')::int,400000,'overview counts all words');
select is((public.private_journal_overview(current_date-83,current_date)->>'total')::int,10000,'overview counts all entries');
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(jsonb_array_length(public.private_journal_page('',null,null,'newest',0)),0,'second account sees no summaries');
select is((public.private_journal_overview(current_date-83,current_date)->>'total')::int,0,'second account sees no counts');
select ok(not has_function_privilege('anon','public.private_journal_page(text,text,date,text,integer)','execute'),'anonymous page RPC denied');
select ok(not has_function_privilege('anon','public.private_journal_overview(date,date)','execute'),'anonymous overview RPC denied');
select * from finish();
rollback;
