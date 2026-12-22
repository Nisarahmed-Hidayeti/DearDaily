-- The comment feature landed after the original MFA change. Keep its private
-- account RPCs behind the same verified-factor assurance gate.
create or replace function deardaily_private.require_permanent_account()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_anonymous boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  select u.is_anonymous into v_anonymous
  from auth.users u where u.id = auth.uid();
  if not found or v_anonymous is distinct from false then
    raise exception 'A permanent account is required' using errcode = '42501';
  end if;
  if not public.deardaily_mfa_gate_satisfied() then
    raise exception 'Second-factor verification required' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;
revoke all on function deardaily_private.require_permanent_account() from public, anon, authenticated;

-- Viewer state contains account-specific facts (ownership, report, and block
-- status) even though the comment text itself is public.
alter function public.dd_comment_viewer_state(uuid, uuid, uuid[])
  rename to dd_comment_viewer_state_before_mfa;
revoke all on function public.dd_comment_viewer_state_before_mfa(uuid, uuid, uuid[])
  from public, anon, authenticated;
create function public.dd_comment_viewer_state(
  p_story_id uuid, p_thread_id uuid, p_comment_ids uuid[]
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.deardaily_mfa_gate_satisfied() then
    raise exception 'Second-factor verification required' using errcode = '42501';
  end if;
  return public.dd_comment_viewer_state_before_mfa(
    p_story_id, p_thread_id, p_comment_ids
  );
end;
$$;
revoke all on function public.dd_comment_viewer_state(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.dd_comment_viewer_state(uuid, uuid, uuid[]) to authenticated;
