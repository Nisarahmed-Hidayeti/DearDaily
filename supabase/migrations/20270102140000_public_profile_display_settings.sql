create or replace function public.valid_profile_panel(value jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(value) is distinct from 'object'
 or octet_length(value::text)>2048
 or value-array['show_count','show_words','show_streak','interests','link'] <> '{}'::jsonb then
  return false;
 end if;
 if value?'show_count' and jsonb_typeof(value->'show_count') is distinct from 'boolean' then return false; end if;
 if value?'show_words' and jsonb_typeof(value->'show_words') is distinct from 'boolean' then return false; end if;
 if value?'show_streak' and jsonb_typeof(value->'show_streak') is distinct from 'boolean' then return false; end if;
 if value?'interests' then
  if jsonb_typeof(value->'interests') is distinct from 'array' or jsonb_array_length(value->'interests')>6 then return false; end if;
  if exists(select 1 from jsonb_array_elements(value->'interests') e where jsonb_typeof(e)<>'string' or char_length(e#>>'{}')>40 or e#>>'{}' ~ '[<>[:cntrl:]]') then return false; end if;
 end if;
 if value?'link' and value->'link'<>'null'::jsonb then
  if jsonb_typeof(value->'link') is distinct from 'string' or char_length(value->>'link')>300
  or value->>'link' !~ '^https://[^/@[:space:]<>]+([/?#][^[:space:]<>]*)?$' then return false; end if;
 end if;
 return true;
exception when others then return false;
end;$$;
