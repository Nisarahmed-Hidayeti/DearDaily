begin;
set local search_path = public, extensions;
select plan(5);
insert into auth.users(id) values
('12000000-0000-0000-0000-000000000001'),('12000000-0000-0000-0000-000000000002');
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
select * from finish();
rollback;
