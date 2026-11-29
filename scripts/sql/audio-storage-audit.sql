-- Operator-only dry run. Returns aggregate counts and bytes, with no object names.
-- Investigate differences. Reservations and queued cleanup can be legitimate.
begin read only;
with tracked as (
  select 'deardaily-voice-private' as bucket, id::text || '.wav' as object_key,
    bytes::bigint as reserved_bytes
  from deardaily_private.voice_assets
  union all
  select 'deardaily-voice-public', c.id::text || '.wav', a.bytes::bigint
  from deardaily_private.voice_copies c
  join deardaily_private.voice_assets a on a.id = c.source_id
),
objects as (
  select bucket_id as bucket, name as object_key,
    case when metadata->>'size' ~ '^[0-9]{1,12}$'
      then (metadata->>'size')::bigint end as object_bytes
  from storage.objects
  where bucket_id in ('deardaily-voice-private', 'deardaily-voice-public')
),
queued as (
  select distinct bucket, object_key from deardaily_private.voice_gc
)
select bucket,
  count(*) filter (where t.object_key is not null) as tracked_count,
  coalesce(sum(t.reserved_bytes), 0) as reserved_bytes,
  count(*) filter (where o.object_key is not null) as physical_objects,
  coalesce(sum(o.object_bytes), 0) as measured_physical_bytes,
  count(*) filter (where o.object_key is not null and o.object_bytes is null) as objects_without_size,
  count(*) filter (where o.object_key is not null and t.object_key is null and q.object_key is null) as untracked_unqueued_objects,
  count(*) filter (where o.object_key is null and t.object_key is not null) as reservations_without_object
from tracked t full join objects o using (bucket, object_key)
left join queued q using (bucket, object_key)
group by bucket
order by bucket;
rollback;
