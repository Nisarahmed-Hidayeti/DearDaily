-- New entries have no assumed mood. Preserve all historical values.
alter table public.journal_entries
  alter column mood drop not null,
  alter column mood drop default;

comment on column public.journal_entries.mood is
  'Optional private mood. Null means no mood was selected. Existing values are preserved.';
