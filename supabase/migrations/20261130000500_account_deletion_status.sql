-- Report only the requesting account's existing request. This does not delete data.
create function public.my_account_deletion_request()
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select requested_at from deardaily_private.deletion_requests
  where user_id = (select auth.uid());
$$;
revoke all on function public.my_account_deletion_request() from public, anon;
grant execute on function public.my_account_deletion_request() to authenticated;
