-- Match the existing quota reservation rules and scope every total to auth.uid().
create function public.account_storage_usage(estimate_entry uuid default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with owner as (select auth.uid() as id),
  recordings as (
    select count(*) as count, coalesce(sum(a.bytes), 0) as bytes
    from deardaily_private.voice_assets a join owner o on a.user_id = o.id
  ),
  copies as (
    select count(*) as count, coalesce(sum(a.bytes), 0) as bytes
    from deardaily_private.voice_copies c
    join owner o on c.user_id = o.id
    join deardaily_private.voice_assets a on a.id = c.source_id and a.user_id = o.id
  ),
  photo_totals as (
    select
      (select coalesce(sum(bytes), 0) from public.private_media m where m.user_id = o.id) as private_bytes,
      (select coalesce(sum(bytes), 0) from public.story_media m where m.user_id = o.id) as public_bytes,
      (select coalesce(sum(bytes), 0) from public.profile_image_assets m where m.user_id = o.id) +
        (select coalesce(sum(bytes), 0) from public.profile_image_copies m where m.user_id = o.id) as profile_bytes
    from owner o
  ),
  estimate as (
    select coalesce(sum(a.bytes), 0) as bytes
    from public.journal_entries e
    join owner o on e.user_id = o.id
    join deardaily_private.voice_assets a on a.entry_id = e.id and a.user_id = o.id and a.ready
    where e.id = estimate_entry and exists (
      select 1 from jsonb_array_elements(e.voice_notes) n
      where n->>'id' = a.id::text and n->'share' = 'true'::jsonb
    )
  )
  select jsonb_build_object(
    'private_audio_bytes', recordings.bytes,
    'private_recordings', recordings.count,
    'public_audio_reserved_bytes', copies.bytes,
    'public_copies', copies.count,
    'audio_limit_bytes', 268435456,
    'audio_remaining_bytes', greatest(0, 268435456 - recordings.bytes - copies.bytes),
    'recording_limit', 500,
    'copy_limit', 500,
    'shared_audio_limit_bytes', 671088640,
    'private_photo_bytes', photo_totals.private_bytes,
    'public_photo_bytes', photo_totals.public_bytes,
    'photo_limit_bytes', 104857600,
    'profile_image_bytes', photo_totals.profile_bytes,
    'estimated_copy_reservation_bytes', estimate.bytes
  )
  from owner, recordings, copies, photo_totals, estimate
  where owner.id is not null;
$$;
revoke all on function public.account_storage_usage(uuid) from public, anon;
grant execute on function public.account_storage_usage(uuid) to authenticated;
