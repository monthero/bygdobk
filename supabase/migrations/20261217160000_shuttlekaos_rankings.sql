begin;

create table public.shuttlekaos_ratings (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  year int not null,
  rating numeric(7, 2) not null default 1000,
  matches int not null default 0,
  won int not null default 0,
  primary key (profile_id, year)
);

create index shuttlekaos_ratings_year_idx on public.shuttlekaos_ratings (year, rating desc);

create table public.shuttlekaos_rating_places (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  year int not null,
  location_id uuid not null references public.shuttlekaos_locations (id) on delete cascade,
  matches int not null default 0,
  primary key (profile_id, year, location_id)
);

create index shuttlekaos_rating_places_location_idx on public.shuttlekaos_rating_places (location_id, year);

alter table public.shuttlekaos_ratings enable row level security;
alter table public.shuttlekaos_rating_places enable row level security;
revoke all on table public.shuttlekaos_ratings from public, anon, authenticated;
revoke all on table public.shuttlekaos_rating_places from public, anon, authenticated;

create function private.shuttlekaos_year(p_session public.shuttlekaos_sessions)
returns int
language sql
stable
set search_path = ''
as $$
  select extract(year from coalesce(p_session.started_at, p_session.created_at) at time zone 'Europe/Oslo')::int;
$$;

create function private.shuttlekaos_side_profiles(p_data jsonb, p_side jsonb)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select array_agg(pr.id)
  from jsonb_array_elements_text(p_side) as member(id)
  left join lateral (
    select pl ->> 'profileId' as profile_id
    from jsonb_array_elements(p_data -> 'players') as pl
    where pl ->> 'id' = member.id
    limit 1
  ) as linked on true
  left join public.profiles pr on pr.id::text = lower(linked.profile_id);
$$;

-- Elo: a side's strength is the average of its players, and players without an account count as 1000.
create function private.shuttlekaos_rebuild_ratings(p_year int)
returns void
language plpgsql
set search_path = ''
as $$
declare
  k_factor constant numeric := 24;
  start_rating constant numeric := 1000;
  v_match record;
  v_home numeric;
  v_away numeric;
  v_delta numeric;
begin
  perform pg_advisory_xact_lock(hashtext('shuttlekaos_ratings'), p_year);
  delete from public.shuttlekaos_ratings where year = p_year;
  delete from public.shuttlekaos_rating_places where year = p_year;

  for v_match in
    select s.location_id, w.winner,
      private.shuttlekaos_side_profiles(s.data, mt -> 'sides' -> 0) as home,
      private.shuttlekaos_side_profiles(s.data, mt -> 'sides' -> 1) as away
    from public.shuttlekaos_sessions s
    cross join lateral jsonb_array_elements(s.data -> 'rounds') with ordinality as rds(rd, rd_n)
    cross join lateral jsonb_array_elements(rd -> 'matches') with ordinality as mts(mt, mt_n)
    cross join lateral (
      select private.shuttlekaos_match_winner(s.data -> 'settings', mt -> 'games') as winner
    ) as w
    where s.is_public
      and (s.status = 'finished' or (s.status = 'running' and not private.shuttlekaos_is_active(s)))
      and private.shuttlekaos_year(s) = p_year
      and w.winner is not null
    order by coalesce(s.started_at, s.created_at), s.id, rd_n, mt_n
  loop
    insert into public.shuttlekaos_ratings (profile_id, year, rating)
    select m.id, p_year, start_rating
    from unnest(v_match.home || v_match.away) as m(id)
    where m.id is not null
    on conflict do nothing;

    select avg(coalesce(r.rating, start_rating)) into v_home
    from unnest(v_match.home) as m(id)
    left join public.shuttlekaos_ratings r on r.profile_id = m.id and r.year = p_year;

    select avg(coalesce(r.rating, start_rating)) into v_away
    from unnest(v_match.away) as m(id)
    left join public.shuttlekaos_ratings r on r.profile_id = m.id and r.year = p_year;

    v_delta := k_factor * (
      (case v_match.winner when 0 then 1 when 1 then 0 else 0.5 end)
      - 1 / (1 + power(10::numeric, (v_away - v_home) / 400))
    );

    update public.shuttlekaos_ratings
    set rating = rating + v_delta, matches = matches + 1, won = won + (v_match.winner = 0)::int
    where year = p_year and profile_id = any(v_match.home);

    update public.shuttlekaos_ratings
    set rating = rating - v_delta, matches = matches + 1, won = won + (v_match.winner = 1)::int
    where year = p_year and profile_id = any(v_match.away);

    if v_match.location_id is not null then
      insert into public.shuttlekaos_rating_places (profile_id, year, location_id, matches)
      select m.id, p_year, l.id, 1
      from unnest(v_match.home || v_match.away) as m(id)
      join public.shuttlekaos_locations l on l.id = v_match.location_id
      where m.id is not null
      on conflict (profile_id, year, location_id) do update
      set matches = public.shuttlekaos_rating_places.matches + 1;
    end if;
  end loop;
end;
$$;

-- A failed rebuild must never stop a session from saving; the nightly job catches up.
create function private.shuttlekaos_ratings_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year int;
begin
  for v_year in
    select distinct y from (
      select private.shuttlekaos_year(old) as y where old.status = 'finished' and old.is_public
      union all
      select private.shuttlekaos_year(new) where tg_op = 'UPDATE' and new.status = 'finished' and new.is_public
    ) years
  loop
    begin
      perform private.shuttlekaos_rebuild_ratings(v_year);
    exception when others then
      raise warning 'ShuttleKaos ratings for % not rebuilt: %', v_year, sqlerrm;
    end;
  end loop;
  return null;
end;
$$;

create trigger shuttlekaos_sessions_ratings_updated
after update on public.shuttlekaos_sessions
for each row
when (
  ((old.status = 'finished' and old.is_public) or (new.status = 'finished' and new.is_public))
  and (
    old.status is distinct from new.status
    or old.is_public is distinct from new.is_public
    or old.data -> 'rounds' is distinct from new.data -> 'rounds'
    or jsonb_path_query_array(old.data, '$.players[*].profileId')
      is distinct from jsonb_path_query_array(new.data, '$.players[*].profileId')
  )
)
execute function private.shuttlekaos_ratings_changed();

create trigger shuttlekaos_sessions_ratings_deleted
after delete on public.shuttlekaos_sessions
for each row
when (old.status = 'finished' and old.is_public)
execute function private.shuttlekaos_ratings_changed();

create function private.shuttlekaos_this_year()
returns int
language sql
stable
set search_path = ''
as $$
  select extract(year from now() at time zone 'Europe/Oslo')::int;
$$;

create function private.shuttlekaos_ranked(p_viewer uuid, p_year int)
returns table (profile_id uuid, name text, avatar_url text, rating numeric, matches int, won int)
language sql
stable
set search_path = ''
as $$
  select r.profile_id, p.name, p.avatar_url, r.rating, r.matches, r.won
  from public.shuttlekaos_ratings r
  join public.profiles p on p.id = r.profile_id
  where r.year = p_year
    and r.matches >= 5
    and (
      p.id = p_viewer
      or p.shuttlekaos_visibility = 'all'
      or (p.shuttlekaos_visibility = 'friends' and p.id in (select private.shuttlekaos_friend_ids(p_viewer)))
    );
$$;

create function public.shuttlekaos_rankings(p_scope text, p_key text, p_year int)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_year int := coalesce(p_year, private.shuttlekaos_this_year());
begin
  if v_uid is null then
    raise exception 'Log in to see rankings' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('region', 'country', 'continent', 'world', 'friends')
    or (p_scope in ('region', 'country', 'continent') and p_key is null) then
    raise exception 'Invalid ranking' using errcode = '22023';
  end if;

  return (
    with friends as (
      select private.shuttlekaos_friend_ids(v_uid) as id
    ),
    pool as (
      select rk.*
      from private.shuttlekaos_ranked(v_uid, v_year) rk
      where case
        when p_scope = 'world' then true
        when p_scope = 'friends' then rk.profile_id = v_uid or rk.profile_id in (select f.id from friends f)
        else exists (
          select 1
          from public.shuttlekaos_rating_places rp
          join public.shuttlekaos_locations l on l.id = rp.location_id
          where rp.profile_id = rk.profile_id
            and rp.year = v_year
            and l.status in ('approved', 'disabled')
            and case p_scope
              when 'region' then l.country_code || ':' || l.region = p_key
              when 'country' then l.country_code = p_key
              else l.continent = p_key
            end
        )
      end
    ),
    placed as (
      select po.*, rank() over (order by round(po.rating) desc) as place
      from pool po
    ),
    shown as (
      select json_build_object(
        'rank', pl.place,
        'profileId', pl.profile_id,
        'name', pl.name,
        'avatarUrl', pl.avatar_url,
        'rating', round(pl.rating)::int,
        'matches', pl.matches,
        'won', pl.won,
        'isMe', pl.profile_id = v_uid,
        'isFriend', pl.profile_id in (select f.id from friends f)
      ) as row, pl.place, pl.profile_id, pl.name
      from placed pl
    )
    select json_build_object(
      'year', v_year,
      'total', (select count(*) from placed),
      'me', (select s.row from shown s where s.profile_id = v_uid),
      'rows', coalesce((
        select json_agg(t.row order by t.place, lower(t.name), t.profile_id)
        from (select * from shown s order by s.place, lower(s.name), s.profile_id limit 100) t
      ), '[]'::json)
    )
  );
end;
$$;

create function public.shuttlekaos_ranking_scopes(p_year int)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_year int := coalesce(p_year, private.shuttlekaos_this_year());
begin
  if v_uid is null then
    raise exception 'Log in to see rankings' using errcode = '42501';
  end if;

  return (
    with played as (
      select rp.profile_id, rp.matches, l.country_code, l.region, l.continent
      from public.shuttlekaos_rating_places rp
      join public.shuttlekaos_locations l on l.id = rp.location_id
      where rp.year = v_year
        and l.status in ('approved', 'disabled')
        and l.country_code is not null
        and l.region is not null
    ),
    regions as (
      select distinct p.country_code, p.region, p.continent from played p
    )
    select json_build_object(
      'year', v_year,
      'years', (
        select coalesce(json_agg(y.year order by y.year desc), '[]'::json)
        from (
          select distinct r.year from public.shuttlekaos_ratings r
          union
          select private.shuttlekaos_this_year()
        ) y
      ),
      'regions', coalesce((
        select json_agg(json_build_object(
          'key', r.country_code || ':' || r.region,
          'region', r.region,
          'countryCode', r.country_code
        ) order by r.country_code, r.region)
        from regions r
      ), '[]'::json),
      'countries', coalesce((
        select json_agg(c.country_code order by c.country_code)
        from (select r.country_code from regions r group by r.country_code having count(*) >= 2) c
      ), '[]'::json),
      'continents', coalesce((
        select json_agg(c.continent order by c.continent)
        from (
          select r.continent from regions r
          where r.continent is not null
          group by r.continent
          having count(distinct r.country_code) >= 2
        ) c
      ), '[]'::json),
      'world', (select count(distinct r.continent) >= 2 from regions r),
      'friends', exists (select 1 from private.shuttlekaos_friend_ids(v_uid)),
      'myRegion', (
        select p.country_code || ':' || p.region
        from played p
        where p.profile_id = v_uid
        group by p.country_code, p.region
        order by sum(p.matches) desc, p.country_code, p.region
        limit 1
      )
    )
  );
end;
$$;

create function public.shuttlekaos_rating(p_profile uuid)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_year int := private.shuttlekaos_this_year();
begin
  if v_uid is null then
    raise exception 'Log in to see players' using errcode = '42501';
  end if;
  if not private.shuttlekaos_can_see(v_uid, p_profile) then
    return null;
  end if;
  return (
    select json_build_object(
      'year', v_year,
      'rating', round(r.rating)::int,
      'matches', r.matches,
      'won', r.won,
      'ranked', r.matches >= 5
    )
    from public.shuttlekaos_ratings r
    where r.profile_id = p_profile and r.year = v_year
  );
end;
$$;

select cron.schedule(
  'shuttlekaos-rebuild-ratings',
  '50 3 * * *',
  $$select private.shuttlekaos_rebuild_ratings(extract(year from now() at time zone 'Europe/Oslo')::int)$$
);

select private.shuttlekaos_rebuild_ratings(y.year)
from (select distinct private.shuttlekaos_year(s) as year from public.shuttlekaos_sessions s) y;

revoke all on function private.shuttlekaos_year(public.shuttlekaos_sessions) from public, anon, authenticated;
revoke all on function private.shuttlekaos_side_profiles(jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.shuttlekaos_rebuild_ratings(int) from public, anon, authenticated;
revoke all on function private.shuttlekaos_ratings_changed() from public, anon, authenticated;
revoke all on function private.shuttlekaos_this_year() from public, anon, authenticated;
revoke all on function private.shuttlekaos_ranked(uuid, int) from public, anon, authenticated;
revoke all on function public.shuttlekaos_rankings(text, text, int) from public, anon;
revoke all on function public.shuttlekaos_ranking_scopes(int) from public, anon;
revoke all on function public.shuttlekaos_rating(uuid) from public, anon;
grant execute on function public.shuttlekaos_rankings(text, text, int) to authenticated;
grant execute on function public.shuttlekaos_ranking_scopes(int) to authenticated;
grant execute on function public.shuttlekaos_rating(uuid) to authenticated;

commit;
