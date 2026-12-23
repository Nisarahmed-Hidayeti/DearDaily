begin;
set local search_path = public, extensions;
select plan(9);
insert into auth.users(id) values
('12000000-0000-0000-0000-000000000001'),('12000000-0000-0000-0000-000000000002');
insert into public.journal_entries(id, user_id, title, body) values
  ('12000000-0000-0000-0000-000000000011','12000000-0000-0000-0000-000000000001','Fixture A','First journal'),
  ('12000000-0000-0000-0000-000000000012','12000000-0000-0000-0000-000000000002','Fixture B','Second journal');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is(public.my_account_deletion_request(), null::timestamptz, 'no request yet');
select lives_ok($$select public.request_account_deletion()$$,'owner records a request');
create temporary table original_request as select public.my_account_deletion_request() as requested_at;
select public.request_account_deletion();
select is(public.my_account_deletion_request(), (select requested_at from original_request), 'repeated submission keeps timestamp');
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is(public.my_account_deletion_request(), null::timestamptz, 'other accounts cannot see the request');
set local role anon;
select throws_ok($$select public.my_account_deletion_request()$$,'42501',null,'anonymous request status denied');
-- The request must preserve writing until Auth actually deletes this fixture.
reset role;
select is((select count(*) from public.journal_entries where id in
  ('12000000-0000-0000-0000-000000000011','12000000-0000-0000-0000-000000000012')),
  2::bigint, 'both journals exist while deletion is pending');
delete from auth.users where id='12000000-0000-0000-0000-000000000001';
select is((select count(*) from deardaily_private.deletion_requests
  where user_id='12000000-0000-0000-0000-000000000001'),0::bigint,'deletion clears the pending request');
select is((select count(*) from public.journal_entries
  where user_id='12000000-0000-0000-0000-000000000001'),0::bigint,'deletion clears the removed account journal');
set local role authenticated;
select is((select body from public.journal_entries where id='12000000-0000-0000-0000-000000000012'),
  'Second journal','the other account retains its original private text');
select * from finish();
rollback;
