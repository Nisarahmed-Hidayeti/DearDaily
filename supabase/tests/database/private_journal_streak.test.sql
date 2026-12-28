begin;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id) values
  ('99000000-0000-4000-8000-000000000001'),
  ('99000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select is(public.private_journal_streak('2026-12-28'::date),0,'empty journal has no streak');

insert into public.journal_entries(id,title,body,entry_date,status,mood)
select gen_random_uuid(), 'Streak fixture ' || n, 'A saved page.', '2026-12-28'::date - n,
  'saved', 'Calm'
from generate_series(0,99) as n;
select is(public.private_journal_streak('2026-12-28'::date),100,'streak reads beyond the calendar window');

insert into public.journal_entries(id,title,body,entry_date,status,mood)
values
  (gen_random_uuid(),'Duplicate day','Another page.','2026-12-28','saved','Calm'),
  (gen_random_uuid(),'Future day','Future page.','2026-12-30','saved','Calm'),
  (gen_random_uuid(),'Draft day','Draft page.','2026-12-29','draft','Calm');
select is(public.private_journal_streak('2026-12-28'::date),100,'multiple entries count once and future entries are excluded');
select is(public.private_journal_streak('2026-12-29'::date),100,'a saved entry yesterday keeps the streak alive');

insert into public.journal_entries(id,title,body,entry_date,status,mood)
values (gen_random_uuid(),'Gap day','A saved page.','2026-12-26','saved','Calm');
select is(public.private_journal_streak('2026-12-28'::date),1,'a missed date ends the streak');

select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(public.private_journal_streak('2026-12-28'::date),0,'streak data is scoped to the signed-in owner');

select * from finish();
rollback;
