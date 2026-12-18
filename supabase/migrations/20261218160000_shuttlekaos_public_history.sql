begin;

create function private.shuttlekaos_match_count(p_data jsonb)
returns int
language sql
immutable
set search_path = ''
as $$
  select count(*)::int
  from jsonb_array_elements(
    case when jsonb_typeof(p_data -> 'rounds') = 'array' then p_data -> 'rounds' else '[]'::jsonb end
  ) as r
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(r -> 'matches') = 'array' then r -> 'matches' else '[]'::jsonb end
  ) as m
  where jsonb_typeof(m -> 'games') = 'array' and jsonb_array_length(m -> 'games') > 0;
$$;

alter table public.shuttlekaos_sessions
  add column match_count int not null generated always as (private.shuttlekaos_match_count(data)) stored;

create index shuttlekaos_sessions_public_past_idx
  on public.shuttlekaos_sessions (started_at desc, id)
  where is_public and match_count > 0;

update public.shuttlekaos_sessions s
set data = jsonb_set(s.data, '{leaders}', w.ids)
from (
  select r.session_id, jsonb_agg(pl ->> 'id' order by n) as ids
  from public.shuttlekaos_results r
  join public.shuttlekaos_sessions played on played.id = r.session_id
  cross join lateral jsonb_array_elements(played.data -> 'players') with ordinality as t(pl, n)
  where r.rank = 1 and pl ->> 'profileId' = r.profile_id::text
  group by r.session_id
) w
where w.session_id = s.id and not (s.data ? 'leaders');

create function private.shuttlekaos_leaders(p_data jsonb, p_with_accounts boolean)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', pl ->> 'name',
    'profileId', case when p_with_accounts then pl -> 'profileId' else 'null'::jsonb end
  ) order by l.n), '[]'::jsonb)
  from jsonb_array_elements_text(
    case when jsonb_typeof(p_data -> 'leaders') = 'array' then p_data -> 'leaders' else '[]'::jsonb end
  ) with ordinality as l(id, n)
  join jsonb_array_elements(p_data -> 'players') as pl on pl ->> 'id' = l.id;
$$;

create function private.shuttlekaos_friends_in(p_data jsonb, p_uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(pl ->> 'name' order by n), '[]'::jsonb)
  from jsonb_array_elements(p_data -> 'players') with ordinality as t(pl, n)
  where p_uid is not null
    and pl ->> 'profileId' in (select f::text from private.shuttlekaos_friend_ids(p_uid) as f);
$$;

create function public.public_shuttlekaos_history(p_offset int, p_limit int, p_location uuid default null)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with past as (
    select s.*, private.shuttlekaos_idle_from(s) as idle_from
    from public.shuttlekaos_sessions s
    where s.is_public
      and s.match_count > 0
      and s.status <> 'canceled'
      and not private.shuttlekaos_is_active(s)
      and (p_location is null or s.data -> 'location' ->> 'locationId' = p_location::text)
  ),
  page as (
    select p.*
    from past p
    order by p.started_at desc nulls last, p.id
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 10), 1), 50)
  )
  select json_build_object(
    'total', (select count(*) from past),
    'items', coalesce((
      select json_agg(json_build_object(
        'id', p.id,
        'shareCode', p.share_code,
        'title', p.title,
        'levels', p.levels,
        'format', p.data -> 'settings' ->> 'format',
        'style', p.data -> 'settings' ->> 'style',
        'organizerName', coalesce(o.first_name, o.name),
        'playerCount', jsonb_array_length(p.data -> 'players'),
        'matchCount', p.match_count,
        'startedAt', private.shuttlekaos_iso(p.started_at),
        'finishedAt', private.shuttlekaos_iso(coalesce(p.finished_at, p.idle_from)),
        'location', p.data -> 'location',
        'winners', private.shuttlekaos_leaders(p.data, (select auth.uid()) is not null),
        'friends', private.shuttlekaos_friends_in(p.data, (select auth.uid()))
      ) order by p.started_at desc nulls last, p.id)
      from page p
      join public.profiles o on o.id = p.owner_id
    ), '[]'::json)
  );
$$;

create function public.shuttlekaos_activity()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'recent', json_build_object(
      'sessions', count(*) filter (where s.started_at > now() - interval '30 days'),
      'matches', coalesce(sum(s.match_count) filter (where s.started_at > now() - interval '30 days'), 0)
    ),
    'total', json_build_object('sessions', count(*), 'matches', coalesce(sum(s.match_count), 0))
  )
  from public.shuttlekaos_sessions s
  where s.match_count > 0 and s.status <> 'canceled';
$$;

create or replace function public.public_shuttlekaos_sessions(p_levels text[])
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with picked as (
    select s.*, o.first_name, o.last_name, o.name as full_name
    from public.shuttlekaos_sessions s
    join public.profiles o on o.id = s.owner_id
    where s.is_public
      and private.shuttlekaos_is_active(s)
      and (coalesce(cardinality(p_levels), 0) = 0 or cardinality(s.levels) = 0 or s.levels && p_levels)
    order by s.status = 'running' desc, s.scheduled_at nulls first, s.created_at desc, s.id
    limit 50
  ),
  organizers as (
    select o.owner_id,
      count(*) over (partition by lower(coalesce(o.first_name, o.full_name))) > 1 as shared
    from (select distinct owner_id, first_name, full_name from picked) o
  ),
  listed as (
    select p.*, private.shown_name(p.first_name, p.last_name, p.full_name, o.shared) as organizer_name
    from picked p
    join organizers o on o.owner_id = p.owner_id
  )
  select coalesce(json_agg(json_build_object(
    'id', l.id,
    'shareCode', l.share_code,
    'title', l.title,
    'status', l.status,
    'isPublic', l.is_public,
    'levels', l.levels,
    'format', l.data -> 'settings' ->> 'format',
    'style', l.data -> 'settings' ->> 'style',
    'organizerId', l.owner_id,
    'organizerName', l.organizer_name,
    'playerCount', jsonb_array_length(l.data -> 'players'),
    'maxPlayers', l.data -> 'maxPlayers',
    'round', case when l.status = 'running' then jsonb_array_length(l.data -> 'rounds') end,
    'friends', private.shuttlekaos_friends_in(l.data, (select auth.uid())),
    'createdAt', private.shuttlekaos_iso(l.created_at),
    'scheduledAt', private.shuttlekaos_iso(l.scheduled_at),
    'startedAt', private.shuttlekaos_iso(l.started_at),
    'finishedAt', private.shuttlekaos_iso(l.finished_at),
    'series', private.shuttlekaos_series_info(l.series_id),
    'location', l.data -> 'location'
  ) order by l.status = 'running' desc, l.scheduled_at nulls first, l.created_at desc, l.id), '[]'::json)
  from listed l;
$$;

create function public.my_last_shuttlekaos_code()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.share_code
  from public.shuttlekaos_sessions s
  where s.owner_id = (select auth.uid()) and s.status <> 'canceled'
  order by s.started_at desc nulls last, s.created_at desc
  limit 1;
$$;

revoke all on function private.shuttlekaos_match_count(jsonb) from public, anon, authenticated;
revoke all on function private.shuttlekaos_leaders(jsonb, boolean) from public, anon, authenticated;
revoke all on function private.shuttlekaos_friends_in(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.public_shuttlekaos_history(int, int, uuid) from public;
revoke all on function public.shuttlekaos_activity() from public;
revoke all on function public.my_last_shuttlekaos_code() from public, anon;
grant execute on function public.public_shuttlekaos_history(int, int, uuid) to anon, authenticated;
grant execute on function public.shuttlekaos_activity() to anon, authenticated;
grant execute on function public.my_last_shuttlekaos_code() to authenticated;

commit;
