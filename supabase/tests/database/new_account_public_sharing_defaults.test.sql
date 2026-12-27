begin;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id) values
  ('97000000-0000-4000-8000-000000000001'),
  ('97000000-0000-4000-8000-000000000002'),
  ('97000000-0000-4000-8000-000000000003');

select is(
  (select defaults_version from deardaily_private.new_account_sharing_defaults
   where user_id = '97000000-0000-4000-8000-000000000001'),
  1::smallint,
  'new Auth users receive the default marker'
);
select ok((select share_avatar_default and share_banner_default
  from deardaily_private.new_account_sharing_defaults
  where user_id = '97000000-0000-4000-8000-000000000001'),
  'new photo and banner defaults start on');
select is((select count(*) from public.public_profiles
  where user_id = '97000000-0000-4000-8000-000000000001'), 0::bigint,
  'signup marker does not create or publish a profile');

-- An older account has no marker. Deleting the fixture row models that
-- pre-migration state; the migration itself performs no backfill.
delete from deardaily_private.new_account_sharing_defaults
where user_id = '97000000-0000-4000-8000-000000000003';
insert into public.public_profiles(user_id, username, display_name, visible)
values ('97000000-0000-4000-8000-000000000003', 'old_private', 'Old private', false);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"97000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.my_new_account_sharing_defaults(), true,
  'new account can read only its own defaults marker');
select is(public.my_new_account_photo_defaults()->>'enabled', 'true',
  'new account photo defaults are enabled');
select is(public.my_new_account_photo_defaults()->>'avatar', 'true',
  'new avatar sharing defaults on');
select is(public.my_new_account_photo_defaults()->>'banner', 'true',
  'new banner sharing defaults on');
select is(public.set_my_new_account_photo_defaults(false, true), true,
  'owner can turn off only the avatar default');
select is(public.my_new_account_photo_defaults()->>'avatar', 'false',
  'avatar choice persists after opt-out');
select is(public.my_new_account_photo_defaults()->>'banner', 'true',
  'banner preference remains on');

select set_config('request.jwt.claims',
  '{"sub":"97000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(public.my_new_account_sharing_defaults(), true,
  'another new account sees its own marker');
select is(public.my_new_account_photo_defaults()->>'avatar', 'true',
  'another account cannot inherit the first account photo choice');

select set_config('request.jwt.claims',
  '{"sub":"97000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(public.my_new_account_sharing_defaults(), false,
  'legacy account without marker does not get new-account defaults');
select is(public.my_new_account_photo_defaults()->>'enabled', 'false',
  'legacy account does not receive photo defaults');
select is(public.my_new_account_photo_defaults()->>'avatar', 'false',
  'legacy account photo value defaults to its existing private behavior');
select is((select visible from public.public_profiles where username = 'old_private'),
  false, 'legacy profile visibility stays unchanged');
select throws_ok($$select * from deardaily_private.new_account_sharing_defaults$$,
  '42501', null, 'authenticated users cannot read the private marker table');

set local role anon;
select set_config('request.jwt.claims', '{}', true);
select throws_ok($$select public.my_new_account_sharing_defaults()$$,
  '42501', null, 'anonymous users cannot call the owner-scoped defaults function');
select throws_ok($$select public.my_new_account_photo_defaults()$$,
  '42501', null, 'anonymous users cannot read owner photo defaults');
select throws_ok($$select public.set_my_new_account_photo_defaults(false, false)$$,
  '42501', null, 'anonymous users cannot change photo defaults');
select throws_ok($$select * from deardaily_private.new_account_sharing_defaults$$,
  '42501', null, 'anonymous users cannot read the private marker table');

set local role postgres;
insert into public.public_profiles(user_id, username, display_name, visible)
values ('97000000-0000-4000-8000-000000000001', 'new_writer', 'New writer', true);
delete from public.public_profiles where username = 'new_writer';
select is((select count(*) from deardaily_private.new_account_sharing_defaults
  where user_id = '97000000-0000-4000-8000-000000000001'), 1::bigint,
  'removing a profile does not erase this Auth account preference');

select * from finish();
rollback;
