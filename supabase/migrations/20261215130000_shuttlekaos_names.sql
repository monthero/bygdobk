begin;

create function private.shown_name(p_first text, p_last text, p_fallback text, p_shared boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_first is null then p_fallback
    when p_shared and p_last is not null then rtrim(left(p_first || ' ' || p_last, 40))
    else rtrim(left(p_first, 40))
  end;
$$;

-- Linked players show their account's first name, or the full name when the first name is shared.
create function private.shuttlekaos_named(p_data jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with players as (
    select t.pl, t.n, pr.first_name, pr.last_name,
      lower(coalesce(pr.first_name, t.pl ->> 'name')) as first_key
    from jsonb_array_elements(p_data -> 'players') with ordinality as t(pl, n)
    left join public.profiles pr
      on pr.id = case
        when t.pl ->> 'profileId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then (t.pl ->> 'profileId')::uuid
      end
  ),
  labeled as (
    select p.pl, p.n,
      private.shown_name(p.first_name, p.last_name, p.pl ->> 'name', count(*) over (partition by p.first_key) > 1)
        as label
    from players p
  ),
  unique_labels as (
    select l.pl, l.n,
      case when count(*) over (partition by lower(l.label)) > 1 then l.pl ->> 'name' else l.label end as name
    from labeled l
  )
  select jsonb_set(p_data, '{players}', coalesce(
    (select jsonb_agg(u.pl || jsonb_build_object('name', u.name) order by u.n) from unique_labels u),
    '[]'::jsonb
  ));
$$;

create or replace function public.shuttlekaos_write(
  p_owner uuid,
  p_data jsonb,
  p_expected int,
  p_removed uuid[],
  p_results jsonb
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_new_per_day constant int := 30;
  max_bytes constant int := 262144;
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_id uuid;
  v_status text := p_data ->> 'status';
  v_scheduled timestamptz;
  v_series uuid;
  v_revision int;
  v_was_active boolean := false;
  v_stored public.shuttlekaos_sessions;
  v_data jsonb;
  v_code text;
  v_linked uuid[];
  v_check uuid[];
  v_busy uuid[];
  v_names json;
  v_tries int := 0;
begin
  if p_owner is null or p_data is null or jsonb_typeof(p_data) <> 'object'
    or octet_length(p_data::text) > max_bytes
    or coalesce(p_data ->> 'id', '') !~* uuid_pattern
    or coalesce(v_status, '') not in ('open', 'running', 'finished')
    or jsonb_typeof(p_data -> 'players') is distinct from 'array'
    or jsonb_typeof(p_data -> 'settings' -> 'levels') is distinct from 'array' then
    raise exception 'Invalid session' using errcode = '22023';
  end if;
  v_id := (p_data ->> 'id')::uuid;
  v_scheduled := (p_data ->> 'scheduledAt')::timestamptz;
  v_series := (p_data ->> 'seriesId')::uuid;
  if v_series is not null and not exists (
    select 1 from public.shuttlekaos_series r where r.id = v_series and r.owner_id = p_owner
  ) then
    raise exception 'Invalid session' using errcode = '22023';
  end if;

  if p_expected is null then
    if (select count(*) from public.shuttlekaos_sessions s
        where s.owner_id = p_owner and s.created_at > now() - interval '1 day') >= max_new_per_day then
      raise exception 'Too many new sessions today' using errcode = 'PT429';
    end if;
    v_revision := 1;
  else
    select * into v_stored
    from public.shuttlekaos_sessions s
    where s.id = v_id
    for update;
    if not found then
      raise exception 'No such session' using errcode = 'P0002';
    end if;
    if v_stored.owner_id <> p_owner then
      raise exception 'Only the organizer can change this session' using errcode = '42501';
    end if;
    if v_stored.revision <> p_expected then
      raise exception 'Session changed meanwhile' using errcode = 'SKSTL';
    end if;
    v_was_active := private.shuttlekaos_is_active(v_stored);
    v_revision := v_stored.revision + 1;
  end if;

  v_data := jsonb_set(p_data, '{revision}', to_jsonb(v_revision));

  select coalesce(array_agg(distinct p.id order by p.id), '{}') into v_linked
  from jsonb_array_elements(v_data -> 'players') as pl
  join public.profiles p
    on p.id = case when pl ->> 'profileId' ~* uuid_pattern then (pl ->> 'profileId')::uuid end
  where not (p.id = any(coalesce(p_removed, '{}')));

  if v_status in ('open', 'running') and private.shuttlekaos_is_due(v_status, v_scheduled)
    and cardinality(v_linked) > 0 then
    -- Locking the profiles makes two writes that link the same account wait for each other.
    perform 1 from public.profiles where id = any(v_linked) order by id for no key update;
    if v_was_active then
      select coalesce(array_agg(l), '{}') into v_check
      from unnest(v_linked) as l
      where not exists (
        select 1 from public.shuttlekaos_players sp where sp.session_id = v_id and sp.profile_id = l
      );
    else
      v_check := v_linked;
    end if;
    select array_agg(distinct sp.profile_id) into v_busy
    from public.shuttlekaos_players sp
    join public.shuttlekaos_sessions s on s.id = sp.session_id
    where sp.profile_id = any(v_check)
      and s.id <> v_id
      and private.shuttlekaos_is_busy(s);
    if v_busy is not null then
      select json_agg(pl ->> 'name' order by n) into v_names
      from jsonb_array_elements(v_data -> 'players') with ordinality as t(pl, n)
      where lower(pl ->> 'profileId') = any(v_busy::text[]);
      raise exception 'A player is already in another session'
        using errcode = 'SKBSY', detail = coalesce(v_names, '[]'::json)::text;
    end if;
  end if;

  v_data := private.shuttlekaos_named(v_data);

  if p_expected is null then
    loop
      begin
        insert into public.shuttlekaos_sessions (
          id, owner_id, share_code, title, status, is_public, levels, data, revision,
          started_at, finished_at, removed_profile_ids, scheduled_at, series_id
        )
        values (
          v_id, p_owner, private.shuttlekaos_share_code(), trim(v_data ->> 'title'), v_status,
          coalesce((v_data ->> 'isPublic')::boolean, true),
          array(select jsonb_array_elements_text(v_data -> 'settings' -> 'levels')),
          v_data, v_revision,
          (v_data ->> 'startedAt')::timestamptz, (v_data ->> 'finishedAt')::timestamptz,
          coalesce(p_removed, '{}'), v_scheduled, v_series
        )
        returning share_code into v_code;
        exit;
      exception when unique_violation then
        -- Retries a taken share code; a taken id fails every time and ends up raised.
        v_tries := v_tries + 1;
        if v_tries >= 5 then
          raise;
        end if;
      end;
    end loop;
  else
    update public.shuttlekaos_sessions
    set title = trim(v_data ->> 'title'),
      status = v_status,
      is_public = coalesce((v_data ->> 'isPublic')::boolean, true),
      levels = array(select jsonb_array_elements_text(v_data -> 'settings' -> 'levels')),
      data = v_data,
      revision = v_revision,
      updated_at = now(),
      started_at = (v_data ->> 'startedAt')::timestamptz,
      finished_at = (v_data ->> 'finishedAt')::timestamptz,
      removed_profile_ids = coalesce(p_removed, '{}'),
      scheduled_at = v_scheduled,
      series_id = v_series
    where id = v_id
    returning share_code into v_code;
  end if;

  delete from public.shuttlekaos_players
  where session_id = v_id and profile_id <> all(v_linked);

  insert into public.shuttlekaos_players (session_id, profile_id)
  select v_id, unnest(v_linked)
  on conflict do nothing;

  delete from public.shuttlekaos_results where session_id = v_id;

  insert into public.shuttlekaos_results (
    session_id, profile_id, rank, played, won, lost, drawn, sets_won, sets_lost, points_for, points_against
  )
  select v_id, r."profileId", r.rank, r.played, r.won, r.lost, r.drawn,
    r."setsWon", r."setsLost", r."pointsFor", r."pointsAgainst"
  from jsonb_to_recordset(coalesce(p_results, '[]'::jsonb)) as r(
    "profileId" uuid, rank int, played int, won int, lost int, drawn int,
    "setsWon" int, "setsLost" int, "pointsFor" int, "pointsAgainst" int
  )
  where r."profileId" = any(v_linked)
  on conflict do nothing;

  if v_series is not null and v_stored.status = 'open' and v_status = 'running' then
    -- Adding the next dates must never stop a session from starting.
    begin
      perform private.shuttlekaos_fill_series(v_series);
    exception when others then
      raise warning 'ShuttleKaos series % not filled: %', v_series, sqlerrm;
    end;
  end if;

  return json_build_object('shareCode', v_code, 'session', v_data);
end;
$$;

create or replace function public.my_shuttlekaos_stats()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Log in to see your stats' using errcode = '42501';
  end if;

  return (
    with mine as (
      select s.id, s.share_code, s.title, s.data, coalesce(s.started_at, s.created_at) as started, r.*,
        case
          when s.data -> 'settings' ->> 'style' = 'doubles' and s.data -> 'settings' ->> 'partners' = 'fixed'
            then jsonb_array_length(s.data -> 'pairs')
          else jsonb_array_length(s.data -> 'players')
        end as entrants,
        (
          select pl ->> 'id'
          from jsonb_array_elements(s.data -> 'players') as pl
          where lower(pl ->> 'profileId') = v_uid::text
          limit 1
        ) as my_id
      from public.shuttlekaos_results r
      join public.shuttlekaos_sessions s on s.id = r.session_id
      where r.profile_id = v_uid
        and not private.shuttlekaos_is_active(s.status, s.updated_at)
    ),
    my_sides as (
      select m.id, m.share_code, m.title, m.data, m.started, m.my_id, side.ids, side.n - 1 = w.winner as won,
        side.n - 1 as my_side, w.winner, rd_n, mt_n, mt -> 'games' as games
      from mine m
      cross join jsonb_array_elements(m.data -> 'rounds') with ordinality as rds(rd, rd_n)
      cross join jsonb_array_elements(rd -> 'matches') with ordinality as mts(mt, mt_n)
      cross join jsonb_array_elements(mt -> 'sides') with ordinality as side(ids, n)
      cross join lateral (select private.shuttlekaos_match_winner(m.data -> 'settings', mt -> 'games') as winner) as w
      where m.my_id is not null and side.ids ? m.my_id and w.winner is not null
    ),
    teammates as (
      select ms.started, ms.won, pl,
        coalesce('id:' || lower(pl ->> 'profileId'), 'name:' || lower(trim(pl ->> 'name'))) as partner_key
      from my_sides ms
      cross join jsonb_array_elements_text(ms.ids) as partner_id
      join lateral jsonb_array_elements(ms.data -> 'players') as pl on pl ->> 'id' = partner_id
      where partner_id <> ms.my_id
    ),
    partners as (
      select t.partner_key,
        count(*) as played,
        count(*) filter (where t.won) as won,
        (array_agg(t.pl order by t.started desc))[1] as latest
      from teammates t
      group by t.partner_key
      order by count(*) desc, count(*) filter (where t.won) desc, t.partner_key
      limit 5
    ),
    partner_profiles as (
      select p.played, p.won, p.latest, pr.id as profile_id, pr.first_name, pr.last_name,
        coalesce(pr.avatar_url, p.latest ->> 'avatarUrl') as avatar_url,
        lower(coalesce(pr.first_name, p.latest ->> 'name')) as first_key
      from partners p
      left join public.profiles pr
        on p.latest ->> 'profileId' is not null and pr.id::text = lower(p.latest ->> 'profileId')
    ),
    shown_partners as (
      select pp.played, pp.won, pp.profile_id, pp.avatar_url,
        private.shown_name(
          pp.first_name, pp.last_name, pp.latest ->> 'name', count(*) over (partition by pp.first_key) > 1
        ) as name
      from partner_profiles pp
    ),
    recent as (
      select ms.share_code, ms.title, ms.started, ms.id, ms.rd_n, ms.mt_n,
        case when ms.winner = -1 then 'drawn' when ms.won then 'won' else 'lost' end as result,
        (select coalesce(sum((g ->> ms.my_side::int)::int), 0) from jsonb_array_elements(ms.games) as g) as points_for,
        (select coalesce(sum((g ->> (1 - ms.my_side)::int)::int), 0) from jsonb_array_elements(ms.games) as g) as points_against
      from my_sides ms
      order by ms.started desc, ms.id desc, ms.rd_n desc, ms.mt_n desc
      limit 10
    ),
    form as (
      select m.*
      from mine m
      order by m.started desc, m.id
      limit 30
    )
    select json_build_object(
      'totals', (
        select json_build_object(
          'sessions', count(*),
          'played', coalesce(sum(m.played), 0),
          'won', coalesce(sum(m.won), 0),
          'lost', coalesce(sum(m.lost), 0),
          'drawn', coalesce(sum(m.drawn), 0),
          'pointsFor', coalesce(sum(m.points_for), 0),
          'pointsAgainst', coalesce(sum(m.points_against), 0),
          'averagePlace', round(avg(m.rank), 1),
          'bestPlace', min(m.rank),
          'wins', count(*) filter (where m.rank = 1),
          'podiums', count(*) filter (where m.rank <= 3)
        )
        from mine m
      ),
      'form', coalesce((
        select json_agg(json_build_object(
          'shareCode', f.share_code,
          'title', f.title,
          'startedAt', private.shuttlekaos_iso(f.started),
          'rank', f.rank,
          'entrants', f.entrants,
          'played', f.played,
          'won', f.won,
          'pointsFor', f.points_for,
          'pointsAgainst', f.points_against
        ) order by f.started, f.id)
        from form f
      ), '[]'::json),
      'recentMatches', coalesce((
        select json_agg(json_build_object(
          'shareCode', rc.share_code,
          'title', rc.title,
          'round', rc.rd_n,
          'result', rc.result,
          'pointsFor', rc.points_for,
          'pointsAgainst', rc.points_against
        ) order by rc.started, rc.id, rc.rd_n, rc.mt_n)
        from recent rc
      ), '[]'::json),
      'partners', coalesce((
        select json_agg(json_build_object(
          'name', sp.name,
          'profileId', sp.profile_id,
          'avatarUrl', sp.avatar_url,
          'played', sp.played,
          'won', sp.won
        ) order by sp.played desc, sp.won desc, lower(sp.name))
        from shown_partners sp
      ), '[]'::json)
    )
  );
end;
$$;

create or replace function public.shuttlekaos_messages(p_code text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.shuttlekaos_sessions := private.shuttlekaos_chat_session(p_code, v_uid);
begin
  return coalesce((
    select json_agg(json_build_object(
      'id', m.id,
      'profileId', m.profile_id,
      'name', coalesce(pl ->> 'name', p.first_name, p.name),
      'avatarUrl', coalesce(p.avatar_url, pl ->> 'avatarUrl'),
      'body', m.body,
      'createdAt', private.shuttlekaos_iso(m.created_at),
      'mine', m.profile_id = v_uid,
      'canDelete', m.profile_id = v_uid or v_session.owner_id = v_uid
    ) order by m.created_at, m.id)
    from (
      select * from public.shuttlekaos_messages
      where session_id = v_session.id
      order by created_at desc, id desc
      limit 200
    ) m
    join public.profiles p on p.id = m.profile_id
    left join lateral (
      select pl from jsonb_array_elements(v_session.data -> 'players') as pl
      where lower(pl ->> 'profileId') = m.profile_id::text
      limit 1
    ) as players on true
  ), '[]'::json);
end;
$$;

create or replace function private.shuttlekaos_summary(p_session public.shuttlekaos_sessions, p_uid uuid)
returns json
language sql
stable
set search_path = ''
as $$
  select json_build_object(
    'id', p_session.id,
    'shareCode', p_session.share_code,
    'title', p_session.title,
    'status', p_session.status,
    'isPublic', p_session.is_public,
    'levels', p_session.levels,
    'organizerName', (select coalesce(o.first_name, o.name) from public.profiles o where o.id = p_session.owner_id),
    'playerCount', jsonb_array_length(p_session.data -> 'players'),
    'maxPlayers', p_session.data -> 'maxPlayers',
    'createdAt', private.shuttlekaos_iso(p_session.created_at),
    'scheduledAt', private.shuttlekaos_iso(p_session.scheduled_at),
    'startedAt', private.shuttlekaos_iso(p_session.started_at),
    'finishedAt', private.shuttlekaos_iso(p_session.finished_at),
    'series', private.shuttlekaos_series_info(p_session.series_id),
    'isOwner', p_session.owner_id = p_uid,
    'isActive', private.shuttlekaos_is_active(p_session),
    'location', p_session.data -> 'location',
    'format', p_session.data -> 'settings' ->> 'format',
    'style', p_session.data -> 'settings' ->> 'style',
    'myResult', (
      select json_build_object('rank', r.rank, 'played', r.played, 'won', r.won, 'pointsFor', r.points_for)
      from public.shuttlekaos_results r
      where r.session_id = p_session.id and r.profile_id = p_uid
    )
  );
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
    order by s.status = 'open' desc, s.scheduled_at nulls first, s.created_at desc, s.id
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
    'createdAt', private.shuttlekaos_iso(l.created_at),
    'scheduledAt', private.shuttlekaos_iso(l.scheduled_at),
    'startedAt', private.shuttlekaos_iso(l.started_at),
    'finishedAt', private.shuttlekaos_iso(l.finished_at),
    'series', private.shuttlekaos_series_info(l.series_id),
    'location', l.data -> 'location'
  ) order by l.status = 'open' desc, l.scheduled_at nulls first, l.created_at desc, l.id), '[]'::json)
  from listed l;
$$;

create or replace function public.search_shuttlekaos_accounts(p_query text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := trim(coalesce(p_query, ''));
  v_escaped text;
begin
  if auth.uid() is null then
    raise exception 'Log in to find players' using errcode = '42501';
  end if;
  if char_length(v_query) not between 2 and 100 then
    raise exception 'Search needs 2 to 100 characters' using errcode = '22023';
  end if;
  v_escaped := replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_');
  return (
    with found as (
      select p.id, p.name, p.first_name, p.last_name, p.avatar_url, p.name ilike (v_escaped || '%') as prefix
      from public.profiles p
      where p.shuttlekaos_findable and p.name ilike ('%' || v_escaped || '%')
      order by prefix desc, lower(p.name), p.id
      limit 8
    )
    select coalesce(json_agg(json_build_object(
      'profileId', f.id,
      'name', f.name,
      'firstName', f.first_name,
      'lastName', f.last_name,
      'avatarUrl', f.avatar_url,
      'busy', exists (
        select 1
        from public.shuttlekaos_players sp
        join public.shuttlekaos_sessions s on s.id = sp.session_id
        where sp.profile_id = f.id and private.shuttlekaos_is_busy(s)
      )
    ) order by f.prefix desc, lower(f.name), f.id), '[]'::json)
    from found f
  );
end;
$$;

create function private.shuttlekaos_rename_player()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  with renamed as (
    select s.id, private.shuttlekaos_named(s.data) as data
    from public.shuttlekaos_sessions s
    join public.shuttlekaos_players sp on sp.session_id = s.id
    where sp.profile_id = new.id
  )
  update public.shuttlekaos_sessions s
  set data = jsonb_set(r.data, '{revision}', to_jsonb(s.revision + 1)),
    revision = s.revision + 1
  from renamed r
  where s.id = r.id and r.data -> 'players' is distinct from s.data -> 'players';
  return new;
end;
$$;

create trigger on_profile_renamed
  after update of first_name, last_name on public.profiles
  for each row
  when (old.first_name is distinct from new.first_name or old.last_name is distinct from new.last_name)
  execute function private.shuttlekaos_rename_player();

with renamed as (
  select s.id, private.shuttlekaos_named(s.data) as data
  from public.shuttlekaos_sessions s
  where exists (select 1 from public.shuttlekaos_players sp where sp.session_id = s.id)
)
update public.shuttlekaos_sessions s
set data = jsonb_set(r.data, '{revision}', to_jsonb(s.revision + 1)),
  revision = s.revision + 1
from renamed r
where s.id = r.id and r.data -> 'players' is distinct from s.data -> 'players';

revoke all on function private.shown_name(text, text, text, boolean) from public, anon, authenticated;
revoke all on function private.shuttlekaos_named(jsonb) from public, anon, authenticated;
revoke all on function private.shuttlekaos_rename_player() from public, anon, authenticated;

commit;
