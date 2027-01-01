begin;
set local search_path=public,extensions;
select no_plan();

select ok((
  select bool_and(c.relrowsecurity and c.relforcerowsecurity)
  from pg_catalog.pg_class c
  where c.oid in (
    'deardaily_private.writer_follows'::regclass,
    'deardaily_private.story_likes'::regclass,
    'deardaily_private.social_notifications'::regclass
  )
),'follow, like, and activity tables force RLS');

select ok(not has_table_privilege('anon','deardaily_private.writer_follows','select')
  and not has_table_privilege('authenticated','deardaily_private.writer_follows','select')
  and not has_table_privilege('anon','deardaily_private.story_likes','select')
  and not has_table_privilege('authenticated','deardaily_private.story_likes','select')
  and not has_table_privilege('anon','deardaily_private.social_notifications','select')
  and not has_table_privilege('authenticated','deardaily_private.social_notifications','select'),
  'no client can read private relationship tables directly');

select ok(not has_function_privilege('anon','public.dd_writer_follow(text,boolean)','execute')
  and has_function_privilege('authenticated','public.dd_writer_follow(text,boolean)','execute')
  and not has_function_privilege('anon','public.dd_story_like(uuid,boolean)','execute')
  and has_function_privilege('authenticated','public.dd_story_like(uuid,boolean)','execute')
  and not has_function_privilege('anon','public.dd_my_social_notification_page(timestamp with time zone,uuid,integer)','execute')
  and has_function_privilege('authenticated','public.dd_my_social_notification_page(timestamp with time zone,uuid,integer)','execute')
  and not has_function_privilege('anon','public.dd_my_following_page(text,text,integer)','execute')
  and has_function_privilege('authenticated','public.dd_my_following_page(text,text,integer)','execute'),
  'only signed-in clients may call the scoped social RPCs');

select ok(not (select p.prosecdef
  from pg_catalog.pg_proc p where p.oid='public.dd_my_following_page(text,text,integer)'::regprocedure)
  and not (select p.prosecdef
  from pg_catalog.pg_proc p where p.oid='public.dd_my_social_notification_page(timestamp with time zone,uuid,integer)'::regprocedure)
  and (select p.proconfig @> array['search_path=""']
  from pg_catalog.pg_proc p where p.oid='public.dd_my_following_page(text,text,integer)'::regprocedure),
  'public social wrappers are invoker functions with an empty search path');

select ok((select c.reloptions @> array['security_invoker=true']
  from pg_catalog.pg_class c where c.oid='public.following_stories'::regclass)
  and not has_table_privilege('anon','public.following_stories','select')
  and has_table_privilege('authenticated','public.following_stories','select'),
  'following stories is a security-invoker view for authenticated readers only');

select * from finish();
rollback;
