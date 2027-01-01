-- Keep the exposed RPCs invoker functions. Privileged, recipient-scoped work
-- stays in the private schema and is callable only by authenticated sessions.
alter function public.dd_my_social_notification_page(timestamptz, uuid, integer)
  set schema deardaily_private;
alter function public.dd_activity_unread_count()
  set schema deardaily_private;
alter function public.dd_mark_social_notification_read(uuid)
  set schema deardaily_private;

revoke all on function deardaily_private.dd_my_social_notification_page(timestamptz, uuid, integer)
  from public, anon, authenticated;
revoke all on function deardaily_private.dd_activity_unread_count()
  from public, anon, authenticated;
revoke all on function deardaily_private.dd_mark_social_notification_read(uuid)
  from public, anon, authenticated;
grant execute on function deardaily_private.dd_my_social_notification_page(timestamptz, uuid, integer)
  to authenticated;
grant execute on function deardaily_private.dd_activity_unread_count()
  to authenticated;
grant execute on function deardaily_private.dd_mark_social_notification_read(uuid)
  to authenticated;

create function public.dd_my_social_notification_page(
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20
)
returns jsonb language sql security invoker set search_path = '' as $$
  select deardaily_private.dd_my_social_notification_page(
    p_before_created_at, p_before_id, p_limit
  );
$$;

create function public.dd_activity_unread_count()
returns integer language sql security invoker set search_path = '' as $$
  select deardaily_private.dd_activity_unread_count();
$$;

create function public.dd_mark_social_notification_read(p_notification_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select deardaily_private.dd_mark_social_notification_read(p_notification_id);
$$;

revoke all on function public.dd_my_social_notification_page(timestamptz, uuid, integer)
  from public, anon, authenticated;
revoke all on function public.dd_activity_unread_count()
  from public, anon, authenticated;
revoke all on function public.dd_mark_social_notification_read(uuid)
  from public, anon, authenticated;
grant execute on function public.dd_my_social_notification_page(timestamptz, uuid, integer)
  to authenticated;
grant execute on function public.dd_activity_unread_count()
  to authenticated;
grant execute on function public.dd_mark_social_notification_read(uuid)
  to authenticated;
