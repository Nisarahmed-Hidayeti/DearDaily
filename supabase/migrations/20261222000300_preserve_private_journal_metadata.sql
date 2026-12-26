-- Keep private journal metadata independent from stricter public-story limits.
alter table public.journal_entries
  drop constraint journal_entries_tags_check,
  add constraint journal_entries_tags_check
    check (
      cardinality(tags) <= 100
      and array_position(tags, null) is null
      and char_length(array_to_string(tags, ',')) <= 3009
    );

create or replace function public.set_journal_pin(target uuid, pinned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare caller uuid := auth.uid();
begin
  if caller is null or pinned is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  perform deardaily_private.require_device_journal_mfa();
  perform pg_advisory_xact_lock(1752621, hashtext(caller::text));
  perform 1 from public.journal_entries
    where id = target and user_id = caller for key share;
  if not found then
    raise exception 'Entry unavailable' using errcode = '42501';
  end if;
  if not pinned then
    delete from public.private_journal_pins
      where entry_id = target and user_id = caller;
  elsif not exists (
    select 1 from public.private_journal_pins where entry_id = target
  ) then
    insert into public.private_journal_pins(entry_id,user_id)
      values(target,caller);
  end if;
end;
$$;
