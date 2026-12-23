-- Require a second-factor session only for accounts that have enrolled one.
-- Keep AAL1 behavior for accounts without a verified factor and preserve public reads.
create function public.deardaily_mfa_gate_satisfied()
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  has_verified_factor boolean;
begin
  if caller is null then return false; end if;
  select exists (
    select 1 from auth.mfa_factors f
    where f.user_id = caller and f.status = 'verified'
  ) into has_verified_factor;
  if not has_verified_factor then return true; end if;
  return coalesce(auth.jwt()->>'aal' in ('aal2', 'aal3'), false);
end;
$$;
revoke all on function public.deardaily_mfa_gate_satisfied() from public, anon;
grant execute on function public.deardaily_mfa_gate_satisfied() to authenticated;

create function public.deardaily_require_aal2() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(auth.jwt()->>'aal' in ('aal2', 'aal3'), false) is not true then
    raise exception 'Second-factor verification required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.deardaily_require_aal2() from public, anon, authenticated;

-- Restrictive policies compose with existing ownership policies.
create policy profiles_mfa_step_up on public.profiles as restrictive for all to authenticated
  using (public.deardaily_mfa_gate_satisfied())
  with check (public.deardaily_mfa_gate_satisfied());
create policy settings_mfa_step_up on public.user_settings as restrictive for all to authenticated
  using (public.deardaily_mfa_gate_satisfied())
  with check (public.deardaily_mfa_gate_satisfied());
create policy journal_entries_mfa_step_up on public.journal_entries as restrictive for all to authenticated
  using (public.deardaily_mfa_gate_satisfied())
  with check (public.deardaily_mfa_gate_satisfied());
create policy private_media_mfa_step_up on public.private_media as restrictive for all to authenticated
  using (public.deardaily_mfa_gate_satisfied())
  with check (public.deardaily_mfa_gate_satisfied());
create policy journal_word_counts_mfa_step_up on public.journal_word_counts as restrictive for all to authenticated
  using (public.deardaily_mfa_gate_satisfied())
  with check (public.deardaily_mfa_gate_satisfied());
create policy private_journal_pins_mfa_step_up on public.private_journal_pins as restrictive for all to authenticated
  using (public.deardaily_mfa_gate_satisfied())
  with check (public.deardaily_mfa_gate_satisfied());

-- Public profiles stay publicly readable. Hidden owner-only profile state and writes
-- require step-up when a verified factor exists.
create policy public_profiles_private_read_mfa_step_up on public.public_profiles as restrictive for select to authenticated
  using (visible or (user_id = (select auth.uid()) and public.deardaily_mfa_gate_satisfied()));
create policy public_profiles_insert_mfa_step_up on public.public_profiles as restrictive for insert to authenticated
  with check (public.deardaily_mfa_gate_satisfied());
create policy public_profiles_update_mfa_step_up on public.public_profiles as restrictive for update to authenticated
  using (public.deardaily_mfa_gate_satisfied()) with check (public.deardaily_mfa_gate_satisfied());
create policy public_profiles_delete_mfa_step_up on public.public_profiles as restrictive for delete to authenticated
  using (public.deardaily_mfa_gate_satisfied());

-- Explicitly published snapshots remain public to read; only authoring and revoke
-- operations for an enrolled account require its higher assurance session.
create policy public_stories_insert_mfa_step_up on public.public_stories as restrictive for insert to authenticated
  with check (public.deardaily_mfa_gate_satisfied());
create policy public_stories_update_mfa_step_up on public.public_stories as restrictive for update to authenticated
  using (public.deardaily_mfa_gate_satisfied()) with check (public.deardaily_mfa_gate_satisfied());
create policy public_stories_delete_mfa_step_up on public.public_stories as restrictive for delete to authenticated
  using (public.deardaily_mfa_gate_satisfied());

-- SECURITY DEFINER functions bypass RLS; rename the unchanged implementation,
-- revoke direct client access, and expose a gated wrapper with the same RPC contract.
alter function public.account_storage_usage(uuid) rename to account_storage_usage_before_mfa;
revoke all on function public.account_storage_usage_before_mfa(uuid) from public, anon, authenticated;
create function public.account_storage_usage(estimate_entry uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.account_storage_usage_before_mfa(estimate_entry);
end; $$;
revoke all on function public.account_storage_usage(uuid) from public, anon;
grant execute on function public.account_storage_usage(uuid) to authenticated;

alter function public.reserve_journal_media(uuid,uuid,integer) rename to reserve_journal_media_before_mfa;
revoke all on function public.reserve_journal_media_before_mfa(uuid,uuid,integer) from public, anon, authenticated;
create function public.reserve_journal_media(entry uuid, media uuid, byte_count integer) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.reserve_journal_media_before_mfa(entry, media, byte_count);
end; $$;
revoke all on function public.reserve_journal_media(uuid,uuid,integer) from public, anon;
grant execute on function public.reserve_journal_media(uuid,uuid,integer) to authenticated;

alter function public.prune_unused_journal_media() rename to prune_unused_journal_media_before_mfa;
revoke all on function public.prune_unused_journal_media_before_mfa() from public, anon, authenticated;
create function public.prune_unused_journal_media() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.prune_unused_journal_media_before_mfa();
end; $$;
revoke all on function public.prune_unused_journal_media() from public, anon;
grant execute on function public.prune_unused_journal_media() to authenticated;

alter function public.reserve_voice_note(uuid,uuid,integer,numeric) rename to reserve_voice_note_before_mfa;
revoke all on function public.reserve_voice_note_before_mfa(uuid,uuid,integer,numeric) from public, anon, authenticated;
create function public.reserve_voice_note(entry uuid, media uuid, byte_count integer, seconds numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.reserve_voice_note_before_mfa(entry, media, byte_count, seconds);
end; $$;
revoke all on function public.reserve_voice_note(uuid,uuid,integer,numeric) from public, anon;
grant execute on function public.reserve_voice_note(uuid,uuid,integer,numeric) to authenticated;

alter function public.reserve_profile_image(uuid,text,integer) rename to reserve_profile_image_before_mfa;
revoke all on function public.reserve_profile_image_before_mfa(uuid,text,integer) from public, anon, authenticated;
create function public.reserve_profile_image(media uuid, slot text, byte_count integer) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.reserve_profile_image_before_mfa(media, slot, byte_count);
end; $$;
revoke all on function public.reserve_profile_image(uuid,text,integer) from public, anon;
grant execute on function public.reserve_profile_image(uuid,text,integer) to authenticated;

alter function public.my_profile_images() rename to my_profile_images_before_mfa;
revoke all on function public.my_profile_images_before_mfa() from public, anon, authenticated;
create function public.my_profile_images() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.my_profile_images_before_mfa();
end; $$;
revoke all on function public.my_profile_images() from public, anon;
grant execute on function public.my_profile_images() to authenticated;

alter function public.prune_profile_images() rename to prune_profile_images_before_mfa;
revoke all on function public.prune_profile_images_before_mfa() from public, anon, authenticated;
create function public.prune_profile_images() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.prune_profile_images_before_mfa();
end; $$;
revoke all on function public.prune_profile_images() from public, anon;
grant execute on function public.prune_profile_images() to authenticated;

alter function public.my_public_profile() rename to my_public_profile_before_mfa;
revoke all on function public.my_public_profile_before_mfa() from public, anon, authenticated;
create function public.my_public_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.my_public_profile_before_mfa();
end; $$;
revoke all on function public.my_public_profile() from public, anon;
grant execute on function public.my_public_profile() to authenticated;

alter function public.set_public_streak(boolean,date) rename to set_public_streak_before_mfa;
revoke all on function public.set_public_streak_before_mfa(boolean,date) from public, anon, authenticated;
create function public.set_public_streak(enabled boolean, today date default current_date) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.set_public_streak_before_mfa(enabled, today);
end; $$;
revoke all on function public.set_public_streak(boolean,date) from public, anon;
grant execute on function public.set_public_streak(boolean,date) to authenticated;

alter function public.set_public_rhythm(boolean,date) rename to set_public_rhythm_before_mfa;
revoke all on function public.set_public_rhythm_before_mfa(boolean,date) from public, anon, authenticated;
create function public.set_public_rhythm(enabled boolean, today date default current_date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.set_public_rhythm_before_mfa(enabled, today);
end; $$;
revoke all on function public.set_public_rhythm(boolean,date) from public, anon;
grant execute on function public.set_public_rhythm(boolean,date) to authenticated;

alter function public.set_public_writing_visibility(boolean,boolean,text) rename to set_public_writing_visibility_before_mfa;
revoke all on function public.set_public_writing_visibility_before_mfa(boolean,boolean,text) from public, anon, authenticated;
create function public.set_public_writing_visibility(show_streak boolean, show_calendar boolean, zone text default 'UTC') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.set_public_writing_visibility_before_mfa(show_streak, show_calendar, zone);
end; $$;
revoke all on function public.set_public_writing_visibility(boolean,boolean,text) from public, anon;
grant execute on function public.set_public_writing_visibility(boolean,boolean,text) to authenticated;

alter function public.set_journal_pin(uuid,boolean) rename to set_journal_pin_before_mfa;
revoke all on function public.set_journal_pin_before_mfa(uuid,boolean) from public, anon, authenticated;
create function public.set_journal_pin(target uuid, pinned boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  perform public.set_journal_pin_before_mfa(target, pinned);
end; $$;
revoke all on function public.set_journal_pin(uuid,boolean) from public, anon;
grant execute on function public.set_journal_pin(uuid,boolean) to authenticated;

alter function public.set_profile_story_pin(uuid,boolean) rename to set_profile_story_pin_before_mfa;
revoke all on function public.set_profile_story_pin_before_mfa(uuid,boolean) from public, anon, authenticated;
create function public.set_profile_story_pin(target uuid, pinned boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  perform public.set_profile_story_pin_before_mfa(target, pinned);
end; $$;
revoke all on function public.set_profile_story_pin(uuid,boolean) from public, anon;
grant execute on function public.set_profile_story_pin(uuid,boolean) to authenticated;

alter function public.request_account_deletion() rename to request_account_deletion_before_mfa;
revoke all on function public.request_account_deletion_before_mfa() from public, anon, authenticated;
create function public.request_account_deletion() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  perform public.request_account_deletion_before_mfa();
end; $$;
revoke all on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;

alter function public.my_account_deletion_request() rename to my_account_deletion_request_before_mfa;
revoke all on function public.my_account_deletion_request_before_mfa() from public, anon, authenticated;
create function public.my_account_deletion_request() returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.my_account_deletion_request_before_mfa();
end; $$;
revoke all on function public.my_account_deletion_request() from public, anon;
grant execute on function public.my_account_deletion_request() to authenticated;

alter function public.restore_my_public_story_byline(uuid) rename to restore_my_public_story_byline_before_mfa;
revoke all on function public.restore_my_public_story_byline_before_mfa(uuid) from public, anon, authenticated;
create function public.restore_my_public_story_byline(story uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.restore_my_public_story_byline_before_mfa(story);
end; $$;
revoke all on function public.restore_my_public_story_byline(uuid) from public, anon;
grant execute on function public.restore_my_public_story_byline(uuid) to authenticated;

-- Moderation requires AAL2 even for accounts without an enrolled factor.
alter function public.moderation_queue() rename to moderation_queue_before_aal2;
revoke all on function public.moderation_queue_before_aal2() from public, anon, authenticated;
create function public.moderation_queue() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.deardaily_require_aal2();
  return public.moderation_queue_before_aal2();
end; $$;
revoke all on function public.moderation_queue() from public, anon;
grant execute on function public.moderation_queue() to authenticated;

alter function public.moderate_report(uuid,text,text) rename to moderate_report_before_aal2;
revoke all on function public.moderate_report_before_aal2(uuid,text,text) from public, anon, authenticated;
create function public.moderate_report(report uuid, decision text, note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.deardaily_require_aal2();
  perform public.moderate_report_before_aal2(report, decision, note);
end; $$;
revoke all on function public.moderate_report(uuid,text,text) from public, anon;
grant execute on function public.moderate_report(uuid,text,text) to authenticated;

-- The user's moderation notices are account-private even though they contain no
-- journal text.
alter function public.my_moderation_notices() rename to my_moderation_notices_before_mfa;
revoke all on function public.my_moderation_notices_before_mfa() from public, anon, authenticated;
create function public.my_moderation_notices() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.deardaily_mfa_gate_satisfied() then raise exception 'Second-factor verification required' using errcode = '42501'; end if;
  return public.my_moderation_notices_before_mfa();
end; $$;
revoke all on function public.my_moderation_notices() from public, anon;
grant execute on function public.my_moderation_notices() to authenticated;
