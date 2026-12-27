begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();
insert into auth.users (id)
values ('00000000-0000-0000-0000-000000000001');
insert into public.journal_entries (id,user_id,title,mood)
values
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','Existing Calm','Calm'),
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001','Existing Happy','Happy');
select lives_ok(
  $$insert into public.journal_entries(id,user_id,title,mood) values ('00000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-000000000001','No mood',null)$$,
  'a journal entry can omit mood');
select is((select mood from public.journal_entries where id='00000000-0000-0000-0000-000000000011'), 'Calm', 'historical Calm is preserved');
select is((select mood from public.journal_entries where id='00000000-0000-0000-0000-000000000012'), 'Happy', 'historical selected mood is preserved');
select is((select mood from public.journal_entries where id='00000000-0000-0000-0000-000000000013'), null::text, 'unset mood stays null');
select * from finish();
rollback;
