-- Keep derived counts separate from user content and editor versions.
create table public.journal_word_counts (
  entry_id uuid primary key references public.journal_entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  words integer not null check (words >= 0)
);
create index journal_word_counts_owner on public.journal_word_counts(user_id);
alter table public.journal_word_counts enable row level security;
revoke all on public.journal_word_counts from public, anon, authenticated;
grant select on public.journal_word_counts to authenticated;
create policy read_own_word_counts on public.journal_word_counts for select to authenticated
  using (user_id = (select auth.uid()));

create function deardaily_private.count_journal_words(input text)
returns integer language sql immutable strict set search_path = ''
as $$
  select case when input ~ '^[[:space:]]*$' then 0 else
    cardinality(regexp_split_to_array(
      regexp_replace(input, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '[[:space:]]+'
    ))
  end;
$$;
revoke all on function deardaily_private.count_journal_words(text) from public, anon, authenticated;

create function deardaily_private.refresh_journal_word_count()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.journal_word_counts(entry_id,user_id,words)
  values(new.id,new.user_id,deardaily_private.count_journal_words(new.body))
  on conflict (entry_id) do update set user_id=excluded.user_id,words=excluded.words;
  return null;
end;
$$;
revoke all on function deardaily_private.refresh_journal_word_count() from public, anon, authenticated;
create trigger maintain_journal_words_on_insert after insert on public.journal_entries
for each row execute function deardaily_private.refresh_journal_word_count();
create trigger maintain_journal_words_on_edit after update of body,user_id on public.journal_entries
for each row when (old.body is distinct from new.body or old.user_id is distinct from new.user_id)
execute function deardaily_private.refresh_journal_word_count();

insert into public.journal_word_counts(entry_id,user_id,words)
select id,user_id,deardaily_private.count_journal_words(body) from public.journal_entries
on conflict (entry_id) do nothing;

create or replace function public.private_journal_overview(activity_start date, activity_end date)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'total', count(*),
    'words', coalesce(sum(w.words), 0),
    'activity', (
      select coalesce(jsonb_object_agg(entry_date::text, entries), '{}'::jsonb)
      from (
        select entry_date, count(*) as entries
        from public.journal_entries
        where user_id = (select auth.uid()) and status = 'saved'
          and entry_date between greatest(activity_start, activity_end - 83) and activity_end
        group by entry_date
      ) as days
    )
  )
  from public.journal_entries e
  left join public.journal_word_counts w on w.entry_id = e.id
  where e.user_id = (select auth.uid());
$$;
