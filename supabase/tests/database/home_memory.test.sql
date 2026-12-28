begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id) values
  ('91000000-0000-4000-8000-000000000001'),
  ('91000000-0000-4000-8000-000000000002');

select ok(
  has_function_privilege(
    'authenticated',
    'public.dd_home_memory_candidates(date,text,integer)',
    'execute'
  ),
  'authenticated users can request bounded Home memories'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.dd_home_memory_candidates(date,text,integer)',
    'execute'
  ),
  'anonymous users cannot request private Home memories'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"91000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
insert into public.journal_entries(id, title, body, tags, mood, entry_date, status, writing_document)
select
  ('92000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'Home memory ' || n,
  'Private body ' || n,
  array['private-tag-' || n],
  'Calm',
  current_date - n,
  'saved',
  '{"version":1,"content":{"type":"doc"},"page":{"cover":"mountain-dawn","position":50},"icon":"✧"}'::jsonb
from generate_series(1, 5) as n;

select is(
  (select count(*)::int from public.dd_home_memory_candidates(current_date, 'stable-seed', 2)),
  2,
  'Home memory candidate RPC applies its requested row bound'
);
select is(
  (select count(*)::int from public.dd_home_memory_candidates(current_date, 'stable-seed', 100)),
  5,
  'Home memory query returns this account’s saved past entries'
);
select is(
  (select count(*)::int from public.dd_home_memory_candidates(current_date, 'stable-seed', 100)
    where entry_date >= current_date),
  0,
  'Home memory query excludes today and future entries'
);
select is(
  (select count(*)::int from public.dd_home_memory_candidates(current_date, 'stable-seed', 100)
    where cover->>'cover' = 'mountain-dawn' and icon = '✧'),
  5,
  'Home memory returns only the selected cover and icon metadata'
);
select ok(
  not (
    (select coalesce(jsonb_agg(to_jsonb(memory)), '[]'::jsonb)::text
       from public.dd_home_memory_candidates(current_date, 'stable-seed', 100) memory)
    like '%Private body%'
  )
  and not (
    (select coalesce(jsonb_agg(to_jsonb(memory)), '[]'::jsonb)::text
       from public.dd_home_memory_candidates(current_date, 'stable-seed', 100) memory)
    like '%private-tag%'
  ),
  'Home memory metadata never returns private journal bodies or tags'
);
select ok(
  not exists (
    select 1
    from public.dd_home_memory_candidates(current_date, 'stable-seed', 100) memory
    where to_jsonb(memory) ?| array['body', 'mood', 'tags', 'category', 'user_id']
  ),
  'Home memory rows omit body, mood, tags, category, and owner identity fields'
);
select throws_ok(
  $$select * from public.dd_home_memory_candidates(current_date, 'stable-seed', 101)$$,
  '22023', null,
  'Home memory limit cannot exceed 100'
);
select throws_ok(
  $$select * from public.dd_home_memory_candidates(null::date, 'stable-seed', 10)$$,
  '22023', null,
  'Home memory rejects an invalid local date'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"91000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);
select is(
  (select count(*)::int from public.dd_home_memory_candidates(current_date, 'stable-seed', 100)),
  0,
  'a different account cannot read another account’s Home memories'
);

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select * from public.dd_home_memory_candidates(current_date, 'stable-seed', 10)$$,
  '42501', null,
  'anonymous access to private Home memory is rejected'
);

select * from finish();
rollback;
