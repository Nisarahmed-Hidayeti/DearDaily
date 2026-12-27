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
values ('97000000-0000-4000-8000-000000000003', 'old_writer', 'Old writer', true);
insert into public.profile_image_assets(
  id, user_id, kind, object_key, status, bytes, width, height
) values
  ('97000000-0000-4000-8000-000000000011',
   '97000000-0000-4000-8000-000000000003', 'avatar',
   'profile/97000000-0000-4000-8000-000000000003/97000000-0000-4000-8000-000000000011.webp',
   'ready', 128, 512, 512),
  ('97000000-0000-4000-8000-000000000012',
   '97000000-0000-4000-8000-000000000003', 'banner',
   'profile/97000000-0000-4000-8000-000000000003/97000000-0000-4000-8000-000000000012.webp',
   'ready', 256, 1200, 400);
insert into public.profile_image_copies(
  id, user_id, asset_id, kind, object_key, bytes
) values
  ('97000000-0000-4000-8000-000000000021',
   '97000000-0000-4000-8000-000000000003',
   '97000000-0000-4000-8000-000000000011', 'avatar',
   'profile/97000000-0000-4000-8000-000000000021.webp', 128),
  ('97000000-0000-4000-8000-000000000022',
   '97000000-0000-4000-8000-000000000003',
   '97000000-0000-4000-8000-000000000012', 'banner',
   'profile/97000000-0000-4000-8000-000000000022.webp', 256);
insert into public.profile_image_settings(
  user_id, avatar_asset, banner_asset, avatar_copy, banner_copy, banner_position
) values (
  '97000000-0000-4000-8000-000000000003',
  '97000000-0000-4000-8000-000000000011',
  '97000000-0000-4000-8000-000000000012',
  '97000000-0000-4000-8000-000000000021',
  '97000000-0000-4000-8000-000000000022', 37
);
select is(public.public_profile_images('old_writer')->>'avatar',
  '97000000-0000-4000-8000-000000000021',
  'existing account photo consent remains served');
select is(public.public_profile_images('old_writer')->>'banner',
  '97000000-0000-4000-8000-000000000022',
  'existing account banner consent remains served');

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
select is(public.my_new_account_writing_defaults()->>'streak', 'true',
  'new writing streak default on');
select is(public.my_new_account_writing_defaults()->>'calendar', 'true',
  'new writing calendar default on');
select is(public.set_my_new_account_photo_defaults(false, true), true,
  'owner can turn off only the avatar default');
select is(public.my_new_account_photo_defaults()->>'avatar', 'false',
  'avatar choice persists after opt-out');
select is(public.my_new_account_photo_defaults()->>'banner', 'true',
  'banner preference remains on');
select is(public.set_my_new_account_writing_defaults(false, false), true,
  'owner can turn off both writing defaults before public confirmation');
select is(public.my_new_account_writing_defaults()->>'streak', 'false',
  'writing streak opt-out persists privately');
select is(public.my_new_account_writing_defaults()->>'calendar', 'false',
  'writing calendar opt-out persists privately');

select set_config('request.jwt.claims',
  '{"sub":"97000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(public.my_new_account_sharing_defaults(), true,
  'another new account sees its own marker');
select is(public.my_new_account_photo_defaults()->>'avatar', 'true',
  'another account cannot inherit the first account photo choice');
select is(public.my_new_account_writing_defaults()->>'streak', 'true',
  'another account keeps its independent writing defaults');
select is(public.my_new_account_writing_defaults()->>'calendar', 'true',
  'another account keeps its independent calendar default');

select set_config('request.jwt.claims',
  '{"sub":"97000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(public.my_new_account_sharing_defaults(), false,
  'legacy account without marker does not get new-account defaults');
select is(public.my_new_account_photo_defaults()->>'enabled', 'false',
  'legacy account does not receive photo defaults');
select is(public.my_new_account_photo_defaults()->>'avatar', 'false',
  'legacy account photo value defaults to its existing private behavior');
select is(public.my_new_account_writing_defaults()->>'enabled', 'false',
  'legacy account has no new writing preference marker');
select is((select visible from public.public_profiles where username = 'old_writer'),
  true, 'legacy profile visibility stays unchanged');
select throws_ok($$select * from deardaily_private.new_account_sharing_defaults$$,
  '42501', null, 'authenticated users cannot read the private marker table');

set local role anon;
select set_config('request.jwt.claims', '{}', true);
select throws_ok($$select public.my_new_account_sharing_defaults()$$,
  '42501', null, 'anonymous users cannot call the owner-scoped defaults function');
select throws_ok($$select public.my_new_account_photo_defaults()$$,
  '42501', null, 'anonymous users cannot read owner photo defaults');
select throws_ok($$select public.my_new_account_writing_defaults()$$,
  '42501', null, 'anonymous users cannot read owner writing defaults');
select throws_ok($$select public.set_my_new_account_photo_defaults(false, false)$$,
  '42501', null, 'anonymous users cannot change photo defaults');
select throws_ok($$select public.set_my_new_account_writing_defaults(false, false)$$,
  '42501', null, 'anonymous users cannot change writing defaults');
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
