begin;

alter table public.profiles
  add column first_name text check (first_name = trim(first_name) and char_length(first_name) between 1 and 50),
  add column last_name text check (last_name = trim(last_name) and char_length(last_name) between 1 and 50);

create function private.login_full_name(meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(trim(coalesce(meta ->> 'full_name', meta ->> 'name', '')), '\s+', ' ', 'g'), '')
  where position('@' in coalesce(meta ->> 'full_name', meta ->> 'name', '')) = 0;
$$;

create function private.login_first_name(meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(left(coalesce(
    nullif(trim(meta ->> 'given_name'), ''),
    nullif(split_part(private.login_full_name(meta), ' ', 1), '')
  ), 50));
$$;

create function private.login_last_name(meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(left(case
    when nullif(trim(meta ->> 'given_name'), '') is not null then nullif(trim(meta ->> 'family_name'), '')
    else nullif(trim(substr(private.login_full_name(meta), char_length(split_part(private.login_full_name(meta), ' ', 1)) + 1)), '')
  end, 50));
$$;

revoke all on function private.login_full_name(jsonb) from public;
revoke all on function private.login_first_name(jsonb) from public;
revoke all on function private.login_last_name(jsonb) from public;

update public.profiles p
set first_name = private.login_first_name(u.raw_user_meta_data),
  last_name = private.login_last_name(u.raw_user_meta_data)
from auth.users u
where u.id = p.id;

alter table public.profiles drop column name;

alter table public.profiles add column name text not null generated always as (left(coalesce(
  first_name || coalesce(' ' || last_name, ''),
  nullif(split_part(email, '@', 1), ''),
  'Member'
), 100)) stored;

grant update (first_name, last_name) on table public.profiles to authenticated;

create or replace function private.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, first_name, last_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    private.login_first_name(new.raw_user_meta_data),
    private.login_last_name(new.raw_user_meta_data),
    private.avatar_url(new.raw_user_meta_data)
  );
  return new;
end;
$$;

drop function private.display_name(jsonb, text);

commit;
